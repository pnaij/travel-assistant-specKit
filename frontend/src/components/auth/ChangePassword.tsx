import { type FormEvent, useState } from "react";
import { useAuth } from "../../auth";
import { changePassword } from "../../services/auth.api";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

interface Props {
  onClose: () => void;
}

export default function ChangePassword({ onClose }: Props) {
  const { logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      // 改密成功即吊销全部令牌，须重新登录。
      await logout();
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <form
      className="mt-4 flex flex-col gap-3 rounded-xl border bg-card p-4"
      onSubmit={handleSubmit}
      aria-label="修改密码"
    >
      <h2 className="m-0 text-base font-semibold">修改密码</h2>
      <Input
        type="password"
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
        placeholder="当前密码"
        aria-label="当前密码"
        autoComplete="current-password"
      />
      <Input
        type="password"
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
        placeholder="新密码（8–128 位）"
        aria-label="新密码"
        autoComplete="new-password"
      />
      {error ? (
        <p className="m-0 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={submitting || !currentPassword || newPassword.length < 8}>
          {submitting ? "提交中…" : "确认修改"}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          取消
        </Button>
      </div>
    </form>
  );
}
