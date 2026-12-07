const workspaceMediaExtensions = new Set([
  ".pdf",
  ".aac",
  ".aiff",
  ".flac",
  ".m4a",
  ".mp3",
  ".ogg",
  ".opus",
  ".wav",
  ".m4v",
  ".mov",
  ".mp4",
  ".webm",
]);

export function workspaceMediaExtension(filePath: string): string | undefined {
  const base = filePath.split(/[\\/]/).at(-1) ?? "";
  const suffix = base.slice(base.lastIndexOf(".")).toLowerCase();
  return workspaceMediaExtensions.has(suffix) ? suffix : undefined;
}
