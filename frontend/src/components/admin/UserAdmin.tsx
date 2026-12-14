import { type FormEvent, useCallback, useEffect, useState } from "react";
import { createUser, listUsers, resetUserPassword, setUserRole } from "../../services/auth.api";
import type { UserAccount } from "../../types";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";

export default function UserAdmin() {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setUsers(await listUsers());
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await createUser(newUsername, newPassword);
      setNewUsername("");
      setNewPassword("");
      setMessage(`已创建用户 ${newUsername.trim()}`);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleSetRole(id: string, role: "admin" | "user") {
    setError(null);
    setMessage(null);
    try {
      await setUserRole(id, role);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleReset(id: string) {
    setError(null);
    setMessage(null);
    const password = resetPasswords[id] ?? "";
    if (password.length < 8) {
      setError("重置密码需至少 8 位。");
      return;
    }
    try {
      await resetUserPassword(id, password);
      setResetPasswords((prev) => ({ ...prev, [id]: "" }));
      setMessage("密码已重置。");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section aria-label="用户管理" className="mt-6 rounded-xl border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="m-0 text-base font-semibold">用户管理</h2>
      </div>

      <form className="mb-4 flex flex-wrap items-end gap-2" onSubmit={handleCreate}>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">用户名</span>
          <Input
            value={newUsername}
            onChange={(event) => setNewUsername(event.target.value)}
            aria-label="新用户用户名"
            className="w-40"
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">初始密码</span>
          <Input
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            aria-label="新用户初始密码"
            className="w-44"
          />
        </div>
        <Button type="submit" disabled={!newUsername.trim() || newPassword.length < 8}>
          创建用户
        </Button>
      </form>

      {error ? (
        <p className="m-0 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {message ? <p className="m-0 text-sm text-muted-foreground">{message}</p> : null}

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>用户名</TableHead>
              <TableHead>角色</TableHead>
              <TableHead>操作</TableHead>
              <TableHead>重置密码</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell>{user.username}</TableCell>
                <TableCell>{user.role === "admin" ? "管理员" : "普通用户"}</TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleSetRole(user.id, user.role === "admin" ? "user" : "admin")}
                  >
                    {user.role === "admin" ? "降为普通用户" : "设为管理员"}
                  </Button>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Input
                      type="password"
                      value={resetPasswords[user.id] ?? ""}
                      onChange={(event) =>
                        setResetPasswords((prev) => ({ ...prev, [user.id]: event.target.value }))
                      }
                      aria-label={`重置 ${user.username} 的密码`}
                      className="w-36"
                    />
                    <Button type="button" variant="outline" onClick={() => handleReset(user.id)}>
                      重置
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
