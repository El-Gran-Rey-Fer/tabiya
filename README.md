# Tabiya

Tabiya is a chess opening trainer for players who want to know their repertoire well and recall it under pressure.

Build your repertoire, review it with spaced repetition, and learn from the games you actually play. Tabiya shows where you leave your repertoire, where your opponents do, and where your preparation runs out. It is a web app that can be installed on your device and keeps working offline. The interface is currently available in Spanish.

Website: [www.tabiyachess.org](https://www.tabiyachess.org)

## Tech stack

- **Language:** TypeScript 7
- **UI:** React 19, with i18next 27 and react-i18next 18 for translations
- **Build:** Vite 8, @vitejs/plugin-react 6, and vite-plugin-pwa 2 for the installable, offline-capable web app
- **Backend:** Supabase (PostgreSQL database and authentication), through @supabase/supabase-js 2
- **Local storage:** IndexedDB, through idb 8
- **Chess:** chessground 10 for the board, chessops 0.15 for the rules and PGN handling
- **Spaced repetition:** ts-fsrs 5 (FSRS algorithm)
- **Fonts:** Inter and Bitter, through @fontsource 5
- **Testing:** Vitest 5, fake-indexeddb 6, and Playwright 1 for browser tests
- **Linting:** oxlint 1
- **Continuous integration:** GitHub Actions, on Node.js 22
- **Hosting:** Vercel, with a preview deployment for each pull request

To run it locally: `npm install`, then `npm run dev`.

Tabiya is a project by Mate en Dos.

## License

The source code is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE) (AGPL-3.0-or-later). The license covers the code only. It does not grant any rights to the Mate en Dos name or logo.

## Credits

Third-party libraries, fonts, and other resources are listed in [NOTICE.md](NOTICE.md).
