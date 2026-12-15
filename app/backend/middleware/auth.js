const jwt = require("jsonwebtoken");
const { AppError } = require("./errorHandler");
const { actorOf, requireAdmin } = require("../services/accounts");
function createAuth({ db, config, clock }) {
  async function verify(token) {
    let claims;
    try {
      claims = jwt.verify(token, config.jwtSecret, {
        algorithms: ["HS256"],
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
        clockTimestamp: Math.floor(clock.now() / 1000)
      });
    } catch {
      throw new AppError("UNAUTHORIZED", "登录已失效，请重新登录", 401);
    }
    if (!/^\d+$/.test(claims.sub) || !Number.isInteger(claims.ver))
      throw new AppError("UNAUTHORIZED", "登录已失效", 401);
    const [user] = await db.query("SELECT * FROM app_users WHERE id=?", [claims.sub]);
    if (!user || !user.enabled || Number(user.auth_version) !== claims.ver)
      throw new AppError("UNAUTHORIZED", "登录已失效，请重新登录", 401);
    return actorOf(user);
  }
  return {
    verify,
    requireAuth: async (req, res, next) => {
      try {
        const match = /^Bearer (\S+)$/.exec(req.headers.authorization || "");
        if (!match) throw new AppError("UNAUTHORIZED", "请先登录", 401);
        req.actor = await verify(match[1]);
        req.token = match[1];
        if (req.actor.role === "guest") {
          const route = req.originalUrl.split("?")[0];
          const allowed = (req.method === "GET" && ["/api/auth/me", "/api/guest/live", "/api/guest/control", "/api/guest/events"].includes(route)) ||
            (req.method === "POST" && ["/api/auth/logout", "/api/auth/password"].includes(route));
          const controlWrite = (req.method === "PUT" && route === "/api/guest/control/selection") ||
            (req.method === "POST" && /^\/api\/guest\/control\/actions\/(start|pause|resume|next)$/.test(route));
          if (!allowed && !controlWrite) throw new AppError("FORBIDDEN", "Guest 仅可访问现场展示和控制", 403);
        }
        next();
      } catch (e) {
        next(e);
      }
    },
    requireAdmin: (req, res, next) => {
      try {
        requireAdmin(req.actor);
        next();
      } catch (e) {
        next(e);
      }
    },
    signToken: (actor, ver) =>
      jwt.sign({ sub: actor.id, ver, iat: Math.floor(clock.now() / 1000) }, config.jwtSecret, {
        algorithm: "HS256",
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
        expiresIn: config.jwtExpiresIn || "2h"
      })
  };
}
module.exports = { createAuth };
