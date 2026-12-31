# Links an JDownloader

Chrome-Erweiterung, die Links, Click'n'Load und Chrome-Downloads über [MyJDownloader](https://my.jdownloader.org) an den eigenen JDownloader schickt. Der JDownloader kann auf demselben PC, einem NAS oder einem Server laufen.

Privates Projekt, nicht von der AppWork GmbH und nicht mit ihr verbunden.

## Funktionen

- **Rechtsklick-Menü:** Links, markierten Text, Bilder, Videos oder die ganze Seite senden
- **Click'n'Load:** funktioniert auch, wenn JDownloader auf einem anderen Gerät läuft
- **Chrome-Downloads:** werden ab einer einstellbaren Größe (Standard: 50 MB) an JDownloader übergeben. Klappt das nicht, lädt Chrome die Datei selbst.
- **Google Drive:** Aus Drive-Downloads wird wieder ein Datei-Link für JDownloader. Private Dateien brauchen ein gültiges Google-Konto im JDownloader.
- **Captchas:** Bild- und Klick-Captchas, hCaptcha und reCAPTCHA aus JDownloader in Chrome selbst lösen
- **Popup:** Downloads ansehen, starten, pausieren und stoppen

## Installation

Benötigt Chrome ab Version 116.

1. Oben auf **Code → Download ZIP** klicken und das Archiv entpacken.
2. `chrome://extensions` öffnen und den **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** wählen und den Ordner `ext` angeben.
4. Auf der Einstellungsseite mit dem MyJDownloader-Konto anmelden und den JDownloader auswählen.

Zum Aktualisieren den Ordner ersetzen und in `chrome://extensions` auf **Neu laden** klicken.

## Captchas

Im JDownloader muss der Captcha-Löser für MyJDownloader eingeschaltet sein. Die Erweiterung fragt alle 30 Sekunden nach neuen Captchas. Gelöst werden sie von Hand.

Nicht unterstützt werden Cloudflare Turnstile und CutCaptcha, weil JDownloader sie nicht über MyJDownloader weitergibt.

## Berechtigungen und Daten

- Der Zugriff auf alle Webseiten wird für Click'n'Load, die Übergabe von Downloads und das Captcha-Fenster gebraucht.
- Das Passwort wird nicht gespeichert, nur daraus berechnete Schlüssel. Auch sie geben Zugriff auf das MyJDownloader-Konto und liegen im Chrome-Profil.
- Links und Befehle gehen verschlüsselt über `api.jdownloader.org`. Für hCaptcha und reCAPTCHA werden die Skripte der jeweiligen Anbieter geladen.
- Vor der Übergabe eines Downloads prüft die Erweiterung direkt beim Server der Datei, ob sie ohne Anmeldung abrufbar ist.

## Bekannte Grenzen

- Dateien, die eine Anmeldung im Browser brauchen oder deren Größe unbekannt ist, lädt Chrome selbst.
- Das alte Click'n'Load-Format mit DLC-Daten wird nicht unterstützt.

## Lizenz

[MIT](LICENSE)
