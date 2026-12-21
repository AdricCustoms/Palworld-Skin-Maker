# Palworld Skin Maker

Make new looks for any Pal, without Unreal Engine. Paint it, reshape it, add parts from Blender, then install it into your game or package it for the Workshop.

## Download

The programs are not stored in this repository. GitHub builds them from the source shown here:

1. Open the **Actions** tab and pick the newest run with a green tick.
2. Under **Artifacts**, download **Palworld-Skin-Maker**.
3. Unzip it and open `Palworld Skin Maker.exe`.

The run's summary lists the SHA-256 of both programs. To check a file you have, run this in PowerShell and compare:

```powershell
Get-FileHash "Palworld Skin Maker.exe", "SkinMakerEngine.exe"
```

GitHub keeps each build for 90 days. To make a fresh one, open **Actions > Build > Run workflow**.

## What you need

- Windows, and Palworld installed through Steam
- [FModel](https://fmodel.app), run once, for the file that reads the game's data
- PalSchema from the Steam Workshop, for new skins

[How to use Skin Maker](download/How%20to%20use%20Skin%20Maker.txt) explains everything else.

## Build it yourself

On Windows, with Node.js 26:

```
node build.js
node test/smoke.js
```

There are no packages to install. `src/app/WebView2Loader.dll` is Microsoft's own file, and each build checks its signature.

| Folder | What is in it |
| --- | --- |
| `src` | the engine (JavaScript) |
| `src/app` | the program window (C#) |
| `src/assets` | the editor's pages |
| `download` | the how-to that goes into the download |
| `test` | a quick check that the built engine starts |
