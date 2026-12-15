import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
export default function Login() {
  const { login } = useAuth(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(Object.fromEntries(new FormData(e.currentTarget)));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-art">
        <span className="eyebrow">PRECISION / EVERY SHOT</span>
        <div className="target-art">
          <i />
          <i />
          <i />
          <i />
          <b>10</b>
        </div>
        <h1>
          每一发，
          <br />
          都有记录。
        </h1>
        <p>射击训练 · 分组管理 · 成绩统计</p>
        <small>步枪 01—08 / 手枪 09—14</small>
      </section>
      <section className="login-form">
        <span className="eyebrow">RANGE / TRAINING</span>
        <h2>登录靶场训练台</h2>
        <p className="muted">使用管理员为你分配的账号。</p>
        <form onSubmit={submit}>
          <label>
            用户名
            <input name="username" autoComplete="username" required />
          </label>
          <label>
            密码
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "登录中…" : "登录"}
          </button>
        </form>
        <p className="login-note">管理员、浏览用户与 Guest 通过账号权限访问。</p>
      </section>
    </main>
  );
}
