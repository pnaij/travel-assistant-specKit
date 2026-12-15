import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { createUser, listUsers, resetUserPassword, setUserRole } from "../../services/auth.api";
import type { Role, User, UserAccount } from "../../types";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";

const SELF_DEMOTION_NOTE_ID = "self-role-demotion-note";

export default function UserAdmin({ currentUser }: { currentUser: User }) {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<Role>("user");
  const [submitting, setSubmitting] = useState(false);
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** 本地成功写入的版本号：较早发出的列表刷新不得覆盖更新的本地结果。 */
  const mutationVersion = useRef(0);

  const refresh = useCallback(async () => {
    const version = mutationVersion.current;
    try {
      const nextUsers = await listUsers();
      if (mutationVersion.current === version) setUsers(nextUsers);
    } catch (err) {
      if (mutationVersion.current === version) setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const created = await createUser(newUsername, newPassword, newRole);
      mutationVersion.current += 1;
      setUsers((prev) =>
        prev.some((user) => user.id === created.id)
          ? prev.map((user) => (user.id === created.id ? created : user))
          : [...prev, created],
      );
      setNewUsername("");
      setNewPassword("");
      setNewRole("user");
      setMessage(`已创建用户 ${created.username}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetRole(id: string, role: "admin" | "user") {
    setError(null);
    setMessage(null);
    try {
      await setUserRole(id, role);
      mutationVersion.current += 1;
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
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">角色</span>
          <select
            value={newRole}
            onChange={(event) => setNewRole(event.target.value as Role)}
            aria-label="新用户角色"
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
          >
            <option value="user">普通用户</option>
            <option value="admin">管理员</option>
          </select>
        </div>
        <Button
          type="submit"
          disabled={submitting || !newUsername.trim() || newPassword.length < 8}
        >
          {submitting ? "创建中…" : "创建用户"}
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
            {users.map((user) => {
              const isSelf = user.id === currentUser.id;
              const selfCannotDemote = isSelf && user.role === "admin";
              return (
                <TableRow key={user.id}>
                  <TableCell>
                    {user.username}
                    {isSelf ? (
                      <span className="ml-2 rounded-full border px-1.5 py-0.5 text-xs text-muted-foreground">
                        当前账号
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>{user.role === "admin" ? "管理员" : "普通用户"}</TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={selfCannotDemote}
                      aria-describedby={selfCannotDemote ? SELF_DEMOTION_NOTE_ID : undefined}
                      onClick={() =>
                        handleSetRole(user.id, user.role === "admin" ? "user" : "admin")
                      }
                    >
                      {user.role === "admin" ? "降为普通用户" : "设为管理员"}
                    </Button>
                    {selfCannotDemote ? (
                      <p
                        id={SELF_DEMOTION_NOTE_ID}
                        className="m-0 mt-1 text-xs text-muted-foreground"
                      >
                        不能将自己降为普通用户
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Input
                        type="password"
                        value={resetPasswords[user.id] ?? ""}
                        onChange={(event) =>
                          setResetPasswords((prev) => ({
                            ...prev,
                            [user.id]: event.target.value,
                          }))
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
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
