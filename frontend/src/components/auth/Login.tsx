import { type FormEvent, useState } from "react";
import { useAuth } from "../../auth";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await login(username, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-6 px-4 py-16">
      <div>
        <h1 className="mt-0 mb-1 text-2xl font-semibold">登录</h1>
        <p className="m-0 text-sm text-muted-foreground">
          输入管理员分配的账号与密码，进入你的旅行助手。
        </p>
      </div>

      <form className="flex flex-col gap-3" onSubmit={handleSubmit} aria-label="登录">
        <Input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="用户名"
          aria-label="用户名"
          autoComplete="username"
        />
        <Input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="密码"
          aria-label="密码"
          autoComplete="current-password"
        />
        {error ? (
          <p className="m-0 text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={submitting || !username.trim() || !password}>
          {submitting ? "登录中…" : "登录"}
        </Button>
      </form>
    </div>
  );
}
