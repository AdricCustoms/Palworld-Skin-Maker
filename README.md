<div align="center">

<img src="src/assets/fallback_icon.png" width="96" alt="">

# Palworld Skin Maker

**Make new looks for any Pal, without Unreal Engine.**

[![Build](https://github.com/AdricCustoms/Palworld-Skin-Maker/actions/workflows/build.yml/badge.svg)](https://github.com/AdricCustoms/Palworld-Skin-Maker/actions/workflows/build.yml)

[**Download**](https://github.com/AdricCustoms/Palworld-Skin-Maker/releases/latest) · [**Guide**](docs/GUIDE.md) · [Is it safe?](#is-it-safe) · [Report a problem](https://github.com/AdricCustoms/Palworld-Skin-Maker/issues)

<img src="docs/images/ingame.jpg" width="720" alt="A Gobfin with a pirate hat and lightning markings, made with Skin Maker, standing in Palworld">

</div>

## What it does

- **Create new skins** that players pick at the Pal Dressing Facility. The original Pal stays as it is.
- **Change an existing Pal**, starting from the game or from a mod you have installed.
- **Paint** with colors, fades and galaxies, and set metal, shine and glow.
- **Reshape** the model with brushes, or resize single body parts.
- **Use Blender** through glTF, and add new parts such as hats and swords.
- **Give a skin its own Paldeck entry**, with its own number, stats and text.
- **Install** into Palworld with one button, or make a package for the Steam Workshop.

| Paint | Shape |
| --- | --- |
| ![The Paint tab with a color wheel beside the Pal](docs/images/paint.jpg) | ![The Shape tab with brush and size settings beside the Pal](docs/images/shape.jpg) |

## Get started

**You need**

- Windows, and Palworld installed through Steam
- [FModel](https://github.com/4sval/FModel/releases/latest), run once. It downloads the file that reads the game's data. Skin Maker shows you how the first time you open it, and finds FModel by itself if you already use it.
- PalSchema from the Steam Workshop, for new skins

**Install**

1. Download the zip from the [latest release](https://github.com/AdricCustoms/Palworld-Skin-Maker/releases/latest) and unzip it.
2. Open `Palworld Skin Maker.exe`. Keep both programs in the same folder.

**Next:** the [guide](docs/GUIDE.md) makes a skin step by step, with pictures. It also shows how to [add props with Blender](docs/GUIDE.md#5-add-a-prop-with-blender). The download comes with a [text version](download/How%20to%20use%20Skin%20Maker.txt) that covers every tool.

## Is it safe?

You don't have to take my word for it. All the source is here, and GitHub builds the programs from it. Nobody uploads them by hand.

- **It stays on your computer.** Skin Maker's own code never connects to the internet. The editor talks to its engine through an address only your PC can reach (`127.0.0.1`), locked with a new random key each time.
- **It leaves the game's files alone.** Your work is saved as a separate mod. Uninstalling a mod only removes what Skin Maker installed.
- **It only reads your saves**, to warn you when a Pal still wears a skin you are uninstalling.
- **It does not need administrator rights.**

Windows may show a warning the first time, because the programs are not code-signed.

### Check your download

Every release lists the SHA-256 of its files and links to the GitHub run that built them. To compare, run this in PowerShell, in the folder you unzipped:

```powershell
Get-FileHash "Palworld Skin Maker.exe", "SkinMakerEngine.exe"
```

## Build it yourself

On Windows, with [Node.js](https://nodejs.org) 26:

```
node build.js
node test/smoke.js
```

There are no packages to install. The window is compiled with the C# compiler that comes with Windows. `src/app/WebView2Loader.dll` is Microsoft's own file, and every build on GitHub checks its signature.

| Folder | What is in it |
| --- | --- |
| [`src`](src) | the engine (JavaScript) |
| [`src/app`](src/app) | the program window (C#) |
| [`src/assets`](src/assets) | the editor's pages |
| [`test`](test) | a check that the built engine starts and refuses visitors without the key |
| [`docs`](docs) | the guide, its pictures and the release notes |
| [`download`](download) | the texts that go into the download |
| [`.github/workflows`](.github/workflows) | the steps GitHub follows to build and release |

## Credits

Made by [AdricCustoms](https://adriccustoms.com). The parts made by others are listed in the [third-party notices](download/Third-party%20notices.txt).

This is a fan-made tool. It is not affiliated with or endorsed by Pocketpair. Palworld and its characters belong to Pocketpair, Inc.
