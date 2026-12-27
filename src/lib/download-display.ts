/**
 * Pure text helpers for the download cards.
 *
 * The Linux card may only mention a Debian package when the release really
 * contains one. Keeping this rule in one tested helper prevents the format
 * text and the installation hint from drifting apart.
 */
export type LinuxDownloadTexts = {
  appImageFormat: string;
  debFormat: string;
  appImageHint: string;
  debHint: string;
};

export type LinuxDownloadCopy = {
  format: string;
  hint: string;
};

export function linuxDownloadCopy(hasDeb: boolean, texts: LinuxDownloadTexts): LinuxDownloadCopy {
  if (!hasDeb) {
    return {
      format: texts.appImageFormat,
      hint: texts.appImageHint,
    };
  }
  return {
    format: `${texts.appImageFormat}, ${texts.debFormat}`,
    hint: `${texts.appImageHint} ${texts.debHint}`,
  };
}
