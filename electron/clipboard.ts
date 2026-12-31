import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clipboard, ClipboardItem } from 'electron';

const POWERSHELL_TIMEOUT_MS = 20_000;

function runPowerShell(command: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', command],
      { windowsHide: true, timeout: POWERSHELL_TIMEOUT_MS, maxBuffer: 1024 * 1024 },
      (error, _stdout, stderr) => {
        if (error) {
          const detail = `${stderr ?? ''}`.trim();
          reject(new Error(detail || error.message));
        } else {
          resolve();
        }
      },
    );
  });
}

function clipboardScript(payloadPath: string): string {
  const encodedPath = Buffer.from(payloadPath, 'utf8').toString('base64');
  return `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$payloadPath = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedPath}'))
$payload = Get-Content -Raw -LiteralPath $payloadPath -Encoding UTF8 | ConvertFrom-Json
$files = New-Object System.Collections.Specialized.StringCollection
foreach ($entry in @($payload.paths)) { [void]$files.Add([string]$entry) }
$data = New-Object System.Windows.Forms.DataObject
$data.SetFileDropList($files)
$image = $null
if ($payload.imagePath) {
  $image = [System.Drawing.Image]::FromFile([string]$payload.imagePath)
  $data.SetImage($image)
}
try {
  [System.Windows.Forms.Clipboard]::SetDataObject($data, $true, 12, 120)
} finally {
  if ($image) { $image.Dispose() }
}
`;
}

/**
 * Places real files on the Windows clipboard (CF_HDROP) so pasting in File Explorer copies them.
 * When a PNG preview is supplied it is attached to the same clipboard payload, which lets
 * multiple selected images paste as files in Explorer while still providing a bitmap to image apps.
 */
export async function copyPathsToClipboard(paths: string[], previewPng?: Buffer): Promise<void> {
  if (paths.length === 0) throw new Error('There is nothing to copy.');
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'photelly-clip-'));
  try {
    const payload: { paths: string[]; imagePath?: string } = { paths };
    if (previewPng && previewPng.length > 0) {
      const imagePath = path.join(tempDir, 'preview.png');
      await fs.writeFile(imagePath, previewPng);
      payload.imagePath = imagePath;
    }
    const payloadPath = path.join(tempDir, 'payload.json');
    await fs.writeFile(payloadPath, JSON.stringify(payload), 'utf8');
    await runPowerShell(clipboardScript(payloadPath));
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Writes a single PNG bitmap to the clipboard using Electron's W3C-style clipboard API. */
export async function copyPngToClipboard(png: Buffer): Promise<void> {
  if (png.length === 0) throw new Error('The image is empty.');
  const blob = new Blob([new Uint8Array(png)], { type: 'image/png' });
  const item = new ClipboardItem({ 'image/png': blob });
  await clipboard.write([item]);
}
