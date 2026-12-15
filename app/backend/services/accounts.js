const bcrypt = require("bcrypt");
const { AppError } = require("../middleware/errorHandler");
const actorOf = (u) => ({
  id: String(u.id),
  username: u.username,
  role: u.role,
  displayName: u.display_name || u.username,
  enabled: Boolean(u.enabled)
});
function requireAdmin(actor) {
  if (actor?.role !== "admin") throw new AppError("FORBIDDEN", "需要管理员权限", 403);
}
function validateCredentials(username, password) {
  if (
    typeof username !== "string" ||
    !/^[\p{L}\p{N}_.-]{2,64}$/u.test(username) ||
    typeof password !== "string" ||
    password.length < 8 ||
    Buffer.byteLength(password) > 72
  )
    throw new AppError("INVALID_CREDENTIALS", "用户名需2–64字符；密码至少8字符且不超过72字节");
}
function createAccountsService({ db, clock, events }) {
  return {
    async authenticate(username, password) {
      if (
        typeof username !== "string" ||
        typeof password !== "string" ||
        Buffer.byteLength(password) > 72
      )
        throw new AppError("UNAUTHORIZED", "用户名或密码错误", 401);
      const [user] = await db.query("SELECT * FROM app_users WHERE username=?", [username]);
      if (!user || !user.enabled || !(await bcrypt.compare(password, user.password_hash)))
        throw new AppError("UNAUTHORIZED", "用户名或密码错误", 401);
      return { actor: actorOf(user), authVersion: Number(user.auth_version) };
    },
    async createViewer(actor, input) {
      requireAdmin(actor);
      validateCredentials(input.username, input.password);
      const role = input.role === "guest" ? "guest" : "viewer";
      const hash = await bcrypt.hash(input.password, 12);
      const result = await db.query(
        "INSERT INTO app_users(username,password_hash,role,display_name,created_by,action_history) VALUES(?,?,?,?,?,?)",
        [
          input.username,
          hash,
          role,
          String(input.displayName || input.username).slice(0, 64),
          actor.id,
          JSON.stringify([{ action: "create", actorId: actor.id, at: clock.now() }])
        ]
      );
      return {
        id: String(result.insertId),
        username: input.username,
        role,
        enabled: true
      };
    },
    async listViewers(actor) {
      requireAdmin(actor);
      return (await db.query("SELECT * FROM app_users WHERE role IN ('viewer','guest') ORDER BY id")).map(
        actorOf
      );
    },
    async setViewerActive(actor, id, active) {
      requireAdmin(actor);
      if (typeof active !== "boolean") throw new AppError("INVALID_ACTIVE", "启用状态必须为布尔值");
      await db.transaction(async (tx) => {
        const result = await tx.query(
          "UPDATE app_users SET enabled=?,auth_version=auth_version+1,action_history=JSON_ARRAY_APPEND(COALESCE(action_history,JSON_ARRAY()),'$',CAST(? AS JSON)) WHERE id=? AND role IN ('viewer','guest')",
          [
            active ? 1 : 0,
            JSON.stringify({
              action: active ? "enable" : "disable",
              actorId: actor.id,
              at: clock.now()
            }),
            id
          ]
        );
        if (!result.affectedRows) throw new AppError("NOT_FOUND", "浏览账号不存在", 404);
        tx.afterCommit(() => events?.publish({ type: "auth.revoked", userId: String(id) }));
      });
    },
    async invalidateTokens(actor) {
      await db.transaction(async (tx) => {
        await tx.query("UPDATE app_users SET auth_version=auth_version+1 WHERE id=?", [actor.id]);
        tx.afterCommit(() => events?.publish({ type: "auth.revoked", userId: actor.id }));
      });
    },
    async changePassword(actor, currentPassword, password) {
      validateCredentials(actor.username, password);
      await this.authenticate(actor.username, currentPassword);
      const hash = await bcrypt.hash(password, 12);
      await db.transaction(async (tx) => {
        await tx.query(
          "UPDATE app_users SET password_hash=?,auth_version=auth_version+1 WHERE id=?",
          [hash, actor.id]
        );
        tx.afterCommit(() => events?.publish({ type: "auth.revoked", userId: actor.id }));
      });
    }
  };
}
module.exports = { createAccountsService, requireAdmin, actorOf, validateCredentials };
