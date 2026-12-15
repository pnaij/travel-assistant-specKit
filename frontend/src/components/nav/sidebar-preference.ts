const KEY_PREFIX = "travel-assistant-sidebar-collapsed:";

function keyFor(userId: string): string {
  return `${KEY_PREFIX}${userId}`;
}

/**
 * 桌面侧边栏偏好按用户 UUID 隔离；仅供同源前端读取。
 * localStorage 不可用或值非法时默认展开，不阻塞导航。
 */
export function readSidebarCollapsed(userId: string): boolean {
  if (!userId) return false;
  try {
    const value = localStorage.getItem(keyFor(userId));
    return value === "true";
  } catch {
    return false;
  }
}

export function writeSidebarCollapsed(userId: string, collapsed: boolean): void {
  if (!userId) return;
  try {
    localStorage.setItem(keyFor(userId), collapsed ? "true" : "false");
  } catch {
    // 写入失败不阻断视觉状态切换。
  }
}
