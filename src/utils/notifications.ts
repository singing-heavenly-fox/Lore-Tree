// Optional focus-completion notifications. Permission is only requested from
// an explicit user click in the Focus popover.
const NOTIFY_KEY = "loretree-focus-notify";

export function loadNotifyOnComplete(): boolean {
  try {
    return localStorage.getItem(NOTIFY_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveNotifyOnComplete(value: boolean): void {
  try {
    localStorage.setItem(NOTIFY_KEY, String(value));
  } catch {
    // Optional preference; never block on storage.
  }
}

export function canUseNotifications(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export async function requestNotifyPermission(): Promise<
  NotificationPermission | "unsupported"
> {
  if (!canUseNotifications()) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied";
  }
}

export function showFocusNotification(title: string, body: string): void {
  if (!loadNotifyOnComplete() || !canUseNotifications()) return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(title, {
      body,
      icon: "/favicon-32.png",
      tag: "loretree-focus-timer",
    });
  } catch {
    // Some browsers require service-worker notifications; fail quietly.
  }
}
