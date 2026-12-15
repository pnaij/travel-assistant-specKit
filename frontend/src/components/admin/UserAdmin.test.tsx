import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, listUsers, setUserRole } from "../../services/auth.api";
import type { User, UserAccount } from "../../types";
import UserAdmin from "./UserAdmin";

vi.mock("../../services/auth.api", () => ({
  createUser: vi.fn(),
  listUsers: vi.fn(),
  resetUserPassword: vi.fn(),
  setUserRole: vi.fn(),
}));

const currentUser: User = { id: "admin-1", username: "root", role: "admin" };

const existingUser: UserAccount = {
  id: "user-1",
  username: "alice",
  role: "user",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

function account(username: string, role: "admin" | "user", id = `id-${username}`): UserAccount {
  return {
    id,
    username,
    role,
    createdAt: "2026-12-15T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
  };
}

function renderUserAdmin() {
  vi.mocked(listUsers).mockResolvedValue([existingUser]);
  return render(<UserAdmin currentUser={currentUser} />);
}

function usernameInput() {
  return screen.getByRole("textbox", { name: "新用户用户名" });
}

function passwordInput() {
  return screen.getByLabelText("新用户初始密码");
}

function roleSelect() {
  return screen.getByRole("combobox", { name: "新用户角色" });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("管理员建号角色与成功反馈（T009/T010）", () => {
  it("默认普通用户，提交 body 携带默认角色并在成功后展示规范化用户名与列表项", async () => {
    vi.mocked(createUser).mockResolvedValue(account("bob", "user", "user-2"));
    renderUserAdmin();
    await screen.findByText("alice");

    expect(roleSelect()).toHaveValue("user");
    fireEvent.change(usernameInput(), { target: { value: "Bob" } });
    fireEvent.change(passwordInput(), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "创建用户" }));

    await waitFor(() => expect(createUser).toHaveBeenCalledWith("Bob", "password123", "user"));
    expect(await screen.findByText("已创建用户 bob")).toBeInTheDocument();
    expect(usernameInput()).toHaveValue("");
    expect(passwordInput()).toHaveValue("");
    expect(roleSelect()).toHaveValue("user");
    expect(await screen.findByText("bob")).toBeInTheDocument();
  });

  it("原生角色选择可将管理员角色写入请求 body", async () => {
    vi.mocked(createUser).mockResolvedValue(account("carol", "admin", "user-3"));
    renderUserAdmin();
    await screen.findByText("alice");

    fireEvent.change(roleSelect(), { target: { value: "admin" } });
    expect(roleSelect()).toHaveValue("admin");
    fireEvent.change(usernameInput(), { target: { value: "carol" } });
    fireEvent.change(passwordInput(), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "创建用户" }));

    await waitFor(() => expect(createUser).toHaveBeenCalledWith("carol", "password123", "admin"));
    expect(await screen.findByText("已创建用户 carol")).toBeInTheDocument();
  });

  it("提交未决时显示“创建中…”并禁用，重复点击与直接提交只发一次请求", async () => {
    let resolveCreate!: (value: UserAccount) => void;
    vi.mocked(createUser).mockReturnValue(
      new Promise<UserAccount>((resolve) => {
        resolveCreate = resolve;
      }),
    );
    renderUserAdmin();
    await screen.findByText("alice");

    fireEvent.change(usernameInput(), { target: { value: "bob" } });
    fireEvent.change(passwordInput(), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "创建用户" }));

    const pendingButton = await screen.findByRole("button", { name: "创建中…" });
    expect(pendingButton).toBeDisabled();
    fireEvent.click(pendingButton);
    fireEvent.submit(pendingButton.closest("form") as HTMLFormElement);
    expect(createUser).toHaveBeenCalledTimes(1);
    expect(createUser).toHaveBeenCalledWith("bob", "password123", "user");

    await act(async () => {
      resolveCreate(account("bob", "user", "user-2"));
    });
    expect(await screen.findByText("已创建用户 bob")).toBeInTheDocument();
    // 清空后必填项缺失，按既有规则恢复为“创建用户”并保持禁用；关键是不再处于提交态。
    expect(screen.getByRole("button", { name: "创建用户" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "创建中…" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "创建用户" })).toBeDisabled();
  });
});

describe("管理员建号失败反馈（T009/T010）", () => {
  const failures: Array<[string, string]> = [
    ["401", "登录已失效，请重新登录。"],
    ["403", "需要管理员权限。"],
    ["400", "用户名不合法：3–64 位字母/数字/点/下划线/连字符。"],
    ["409", "用户名已存在。"],
    ["500", "请求失败（HTTP 500）"],
  ];

  it.each(failures)("HTTP %s 失败时保留输入与列表并以 alert 展示原因", async (_status, message) => {
    vi.mocked(createUser).mockRejectedValue(new Error(message));
    renderUserAdmin();
    await screen.findByText("alice");

    fireEvent.change(usernameInput(), { target: { value: "bob" } });
    fireEvent.change(passwordInput(), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "创建用户" }));

    await waitFor(() => expect(createUser).toHaveBeenCalledWith("bob", "password123", "user"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);
    expect(usernameInput()).toHaveValue("bob");
    expect(passwordInput()).toHaveValue("password123");
    expect(screen.getByText("alice")).toBeInTheDocument();
    expect(screen.queryByText(/已创建用户/)).not.toBeInTheDocument();
  });

  it("失败后可以用保留的输入重试并只成功创建一次", async () => {
    vi.mocked(createUser)
      .mockRejectedValueOnce(new Error("请求失败（HTTP 500）"))
      .mockResolvedValueOnce(account("bob", "user", "user-2"));
    renderUserAdmin();
    await screen.findByText("alice");

    fireEvent.change(usernameInput(), { target: { value: "bob" } });
    fireEvent.change(passwordInput(), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "创建用户" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("请求失败（HTTP 500）");

    fireEvent.click(screen.getByRole("button", { name: "创建用户" }));

    expect(await screen.findByText("已创建用户 bob")).toBeInTheDocument();
    expect(createUser).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getAllByText("bob")).toHaveLength(1);
  });
});

describe("管理员自降保护（T014）", () => {
  const self = account("root", "admin", "admin-1");
  const otherAdmin = account("ops", "admin", "admin-2");

  it("本人行标注当前账号，降权按钮禁用并提供可访问原因说明", async () => {
    vi.mocked(listUsers).mockResolvedValue([self, otherAdmin]);
    render(<UserAdmin currentUser={currentUser} />);
    await screen.findByText("root");

    const selfRow = screen.getByText("root").closest("tr") as HTMLElement;
    const selfButton = within(selfRow).getByRole("button", { name: "降为普通用户" });
    expect(within(selfRow).getByText("当前账号")).toBeInTheDocument();
    const note = within(selfRow).getByText("不能将自己降为普通用户");
    expect(selfButton).toBeDisabled();
    expect(selfButton).toHaveAccessibleDescription("不能将自己降为普通用户");
    expect(note.id).not.toBe("");

    fireEvent.click(selfButton);
    expect(setUserRole).not.toHaveBeenCalled();

    // 他人行按钮保持可用，不受本人保护影响。
    const otherRow = screen.getByText("ops").closest("tr") as HTMLElement;
    expect(within(otherRow).getByRole("button", { name: "降为普通用户" })).toBeEnabled();
  });

  it("他人角色变更仍调用 setUserRole 并按刷新结果更新行", async () => {
    const updated = { ...otherAdmin, role: "user" as const };
    vi.mocked(listUsers)
      .mockResolvedValueOnce([self, otherAdmin])
      .mockResolvedValue([self, updated]);
    vi.mocked(setUserRole).mockResolvedValue(updated);
    render(<UserAdmin currentUser={currentUser} />);
    await screen.findByText("ops");

    const row = screen.getByText("ops").closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "降为普通用户" }));

    await waitFor(() => expect(setUserRole).toHaveBeenCalledWith("admin-2", "user"));
    const updatedRow = (await screen.findByText("ops")).closest("tr") as HTMLElement;
    expect(within(updatedRow).getByRole("button", { name: "设为管理员" })).toBeEnabled();
  });

  it("他人降权失败显示 alert，不伪造成功或改变行角色", async () => {
    vi.mocked(listUsers).mockResolvedValue([self, otherAdmin]);
    vi.mocked(setUserRole).mockRejectedValue(new Error("不能撤销最后一名管理员。"));
    render(<UserAdmin currentUser={currentUser} />);
    await screen.findByText("ops");

    const row = screen.getByText("ops").closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "降为普通用户" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("不能撤销最后一名管理员。");
    expect(within(row).getByText("管理员")).toBeInTheDocument();
    expect(screen.queryByText(/已创建用户/)).not.toBeInTheDocument();
  });

  it("建号成功后较早发出的列表刷新不会覆盖新行", async () => {
    let resolveInitial!: (users: UserAccount[]) => void;
    vi.mocked(listUsers).mockReturnValueOnce(
      new Promise<UserAccount[]>((resolve) => {
        resolveInitial = resolve;
      }),
    );
    vi.mocked(createUser).mockResolvedValue(account("bob", "user", "user-2"));
    render(<UserAdmin currentUser={currentUser} />);
    await waitFor(() => expect(listUsers).toHaveBeenCalledTimes(1));

    fireEvent.change(usernameInput(), { target: { value: "bob" } });
    fireEvent.change(passwordInput(), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "创建用户" }));
    expect(await screen.findByText("bob")).toBeInTheDocument();

    // 初始列表请求此时才返回旧快照：不得把刚创建的行覆盖掉。
    await act(async () => {
      resolveInitial([existingUser]);
    });
    expect(screen.getByText("bob")).toBeInTheDocument();
    expect(screen.queryByText("alice")).not.toBeInTheDocument();
  });
});
