import {
  readText as tauriReadText,
  writeText as tauriWriteText,
} from "@tauri-apps/plugin-clipboard-manager";

// WebKitGTK/WKWebView block or prompt on navigator.clipboard.readText(), so the
// app uses the native Tauri clipboard plugin.
export async function readClipboardText(): Promise<string> {
  return await tauriReadText();
}

export async function writeClipboardText(text: string): Promise<void> {
  await tauriWriteText(text);
}
