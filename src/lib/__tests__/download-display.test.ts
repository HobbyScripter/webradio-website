import { linuxDownloadCopy } from '@/lib/download-display';

const texts = {
  appImageFormat: 'AppImage (.AppImage)',
  debFormat: 'Debian-Paket (.deb)',
  appImageHint: 'AppImage ausführbar machen (chmod +x) und starten.',
  debHint: 'Ein .deb installierst du über die Paketverwaltung.',
};

describe('linuxDownloadCopy', () => {
  it('mentions only the AppImage when the release has no .deb package', () => {
    expect(linuxDownloadCopy(false, texts)).toEqual({
      format: 'AppImage (.AppImage)',
      hint: 'AppImage ausführbar machen (chmod +x) und starten.',
    });
  });

  it('adds the .deb package to format and hint when the release contains it', () => {
    expect(linuxDownloadCopy(true, texts)).toEqual({
      format: 'AppImage (.AppImage), Debian-Paket (.deb)',
      hint: 'AppImage ausführbar machen (chmod +x) und starten. Ein .deb installierst du über die Paketverwaltung.',
    });
  });
});
