<p align="center">
  <img src="app/ui/logo.png" width="108" alt="Fanshu, a hamster in a tomato hat">
</p>
<h1 align="center">Fanshu · 番薯</h1>
<p align="center"><strong>What’s on tonight?</strong> Browse a season, pick a day and jump to an episode.</p>
<p align="center">
  <a href="https://github.com/InfiniteXyy/fanshu/releases/latest"><strong>Download for Windows x64</strong></a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="#build-from-source">Build from source</a>
</p>
<p align="center">
  <a href="https://github.com/InfiniteXyy/fanshu/actions/workflows/release.yml"><img alt="Windows build" src="https://github.com/InfiniteXyy/fanshu/actions/workflows/release.yml/badge.svg"></a>
  <a href="https://github.com/InfiniteXyy/fanshu/releases/latest"><img alt="Latest version" src="https://img.shields.io/github/v/release/InfiniteXyy/fanshu?color=6857e9"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-27946c"></a>
</p>

![Fall lineup with airing badges, release years and ratings](docs/media/en-grid.png)

## Your first evening with Fanshu

1. Download the **win-x64-portable.zip** asset from [Releases](https://github.com/InfiniteXyy/fanshu/releases/latest). Extract the whole folder and run **番薯.exe**. Keep its neighboring files together.
2. Pick a season and a weekday, or press **Ctrl + K** to search all seasons. Tap the heart on a poster to add it to your watchlist.
3. Choose a show, a source and an episode. Your schedule stays in the sidebar. **F11** toggles fullscreen and **Esc** brings you back.

Choose **Settings → Language → English** to change the interface. You can also switch between Beijing and Tokyo broadcast times, follow the Windows theme and sync the catalog.

## From the whole season to Sunday afternoon

Look for the **Airing** badge and the weekly broadcast time on a show’s card. Finished shows display their premiere year, and upcoming titles show their first air date. The timeline keeps your day and filters, grouping older releases by year. Use **Settings → Sync** to update broadcast information.

![Selecting Sunday, switching to the timeline and returning to the grid](docs/media/en-schedule.gif)

## One watchlist, several sources

Use the sidebar to change the week or jump to a date. Switch between available providers in the same episode view. History remembers the source and episode you picked.

![Opening the episode list and switching from Bilibili to Bahamut and dark mode](docs/media/en-sources.gif)

**Have a Bilibili collection?** Click **+** beside Sources and paste a BV watch link. Fanshu lists the video’s parts or the videos in its public collection. A link ending in `?p=7` opens on part 7. Previously saved BV links work too. Use the refresh button beside Episodes to check for additions.

**While watching**, change speed, reload the page or adjust danmaku on supported players. Optional Anime4K upscaling uses WebGPU locally and falls back to the original picture when a video is protected or the device cannot process it.

![Dark mode with the weekly sidebar, four sources and twelve episodes](docs/media/en-night.png)

## What stays on your PC

- Fanshu needs no account of its own. The ZIP runs without installation. Watchlist, history, added links, cache and site sessions stay in your Windows user profile, outside the app folder. Close the old version before updating. Existing 番刻 profiles are reused when available.
- Covers and show details load from Bangumi. The interface supports English and Simplified Chinese. Missing English titles fall back to the original language. Synopses and provider pages keep the language supplied by their source.
- Playback opens the provider’s page in an isolated Electron view. Site sessions are separate, and remote pages have no Node.js access. Google sign-in for Bahamut uses your default browser for both sign-in and playback. Browser cookies are never imported.
- The app adds no ads. Third-party pages may show their own ads and require an account or a particular region. Fanshu hosts no episodes. Use sources you have permission to access.

## Build from source

Use Windows x64, Node.js 24, npm and PowerShell 7. From the repository root run

```powershell
npm ci
npm run typecheck
npm test
node node_modules/electron/install.js
npm start
```

`npm run smoke` tests the desktop UI in a separate profile. `npm run portable` builds the Windows archive in `dist/v<version>/` and checks each archived file. Compare `Get-FileHash .\Fanshu-*-win-x64-portable.zip` with the matching `.sha256` on the release page.

| Area | Start here |
| --- | --- |
| Calendar, filters, translations | [src/schedule.ts](src/schedule.ts) · [src/i18n.ts](src/i18n.ts) |
| Desktop bridge and navigation | [src/contracts.ts](src/contracts.ts) · [desktop/security.cts](desktop/security.cts) |
| Sources and episode lists | [desktop/library.cts](desktop/library.cts) · [desktop/collections.cts](desktop/collections.cts) |
| Playback and upscaling | [src/player](src/player) · [desktop/players.cts](desktop/players.cts) |

The [Windows workflow](.github/workflows/release.yml) builds on pull requests and pushes to main. A `vX.Y.Z` tag matching both package versions publishes the verified ZIP and checksum to GitHub Releases.

## Credits

Original code is available under the [MIT license](LICENSE). Fanshu uses [Electron](https://www.electronjs.org/), React, TypeScript, [shadcn/ui](https://ui.shadcn.com/), Tailwind CSS v4, [Liquid Glass](https://liquidglass.onemorethink.dev/) for the weekday selector and Anime4K. The catalog comes from [bangumi-data](https://github.com/bangumi-data/bangumi-data) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Ratings and covers come from [Bangumi](https://bgm.tv/). See [notices](app/NOTICE.txt) for third-party rights.
