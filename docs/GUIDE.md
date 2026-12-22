# Skin Maker guide

This guide makes one skin from start to finish: a Cattiva with blue paint and a top hat made in Blender. The same steps work for any Pal and any prop.

**Contents**

1. [Before you start](#1-before-you-start)
2. [Choose what to make](#2-choose-what-to-make)
3. [Paint](#3-paint)
4. [Change the shape](#4-change-the-shape)
5. [Add a prop with Blender](#5-add-a-prop-with-blender)
6. [Edit the Pal itself in Blender](#6-edit-the-pal-itself-in-blender)
7. [Edit textures in a paint program](#7-edit-textures-in-a-paint-program)
8. [Paldeck entry](#8-paldeck-entry)
9. [Save, play and share](#9-save-play-and-share)
10. [If something goes wrong](#10-if-something-goes-wrong)

## 1. Before you start

| You need | Why |
| --- | --- |
| Windows, and Palworld from Steam | Skin Maker reads the Pals from your own game, on any drive |
| [FModel](https://github.com/4sval/FModel/releases/latest), run once | it downloads `oodle-data-shared.dll`, which opens the game's files |
| PalSchema, from the Steam Workshop | only for new skins |
| [Blender](https://www.blender.org) | only for props and bigger model changes. This guide was tested with Blender 5.3 |

Download the zip from the [latest release](https://github.com/AdricCustoms/Palworld-Skin-Maker/releases/latest), unzip it, and open `Palworld Skin Maker.exe`. Keep both programs in the same folder.

### The first time you open it

Skin Maker looks for Palworld and FModel by itself. If both say **Ready**, press **Start making skins** and you are done. If not, this window walks you through it:

![The setup window: Palworld is found, and three steps to set up FModel](images/guide/setup.jpg)

1. **Download FModel** opens its download page. Take `FModel.zip`, under Assets.
2. **Open the FModel folder** opens a folder made for it, inside Skin Maker's own folder. Open the zip and drag what is inside into that folder.
3. Open `FModel.exe` there. Press the **…** button beside Directory, pick your Palworld folder and press **OK**. FModel then downloads the file, and Skin Maker's window changes to **Ready** by itself.

FModel needs .NET 10 from Microsoft. If Windows says it is missing, the setup window has a link to it.

Do you have FModel already, or is Palworld in an unusual place? Use **Choose folder…**. You can change both later with **Options** on the first screen.

## 2. Choose what to make

| | Create a new skin | Change an existing Pal |
| --- | --- | --- |
| **Result** | an extra look that players choose at the Pal Dressing Facility | every Pal of that kind gets the new look |
| **The original look** | stays | is replaced while the mod is installed |
| **Needs PalSchema** | yes | no |

Your work is always saved as a separate mod. The game's own files are never changed.

For this guide, press **Create a new skin** and pick Cattiva.

![The list of Pals, searched for "cat"](images/guide/pick-a-pal.jpg)

Fill in the form:

- **Skin name** is what players see.
- **Blueprint to start from** is the look your skin begins as a copy of. The alpha version is filled in for you.
- **Mod name** holds one or more skins. Use the same name again to add another skin to the same mod.
- **Your name** is shown as the author.

![The form with a skin name, blueprints and a mod name](images/guide/skin-details.jpg)

Press **Start editing**. You can come back to this form with **Skin details** at the top.

## 3. Paint

On the **Paint** tab, choose a color, then click the Pal with **Fill**.

![Cattiva with blue arms and legs](images/guide/paint.jpg)

| Tool | What it does |
| --- | --- |
| **Select** | limits the other tools to the parts you click. **Swap** turns the selection around |
| **Fill** | paints the whole part you click |
| **Brush** | paints where you draw |
| **Erase** | removes paint added since the last save |

- **Each click takes** sets how much Fill and Select pick up: a small part, a limb or the whole Pal.
- **Color**, **Fade**, **Galaxy** and **Shift** are four ways to color. Shift turns the Pal's own colors around the color wheel.
- **Keep texture detail** at 100% keeps the fur and shading. At 0% the color is flat.
- **Surface** sets metal, shine, reflections and glow.
- **Painted parts** lists what you painted. Click one to change it.

To move around: hold the **middle** mouse button to turn, hold the **right** button to move, and use the **wheel** to zoom.

> On many Pals the left and right side share one texture, so they change together.

## 4. Change the shape

On the **Shape** tab, **Grab**, **Inflate**, **Shrink** and **Smooth** work like brushes. To resize one part, pick it with **Select** and move the lower **Size** slider.

![The Shape tab, with brushes above the Pal and size settings on the right](images/guide/shape.jpg)

For anything bigger, use Blender.

## 5. Add a prop with Blender

A prop is anything new on the Pal: a hat, glasses, a sword, a backpack.

### Export the Pal

On the **Files** tab, press **Export glTF** and save the `.glb` file. It holds the model, its skeleton, its materials and all textures, including paint you have not saved yet.

### Make the prop

1. In Blender, start with an empty scene and choose **File > Import > glTF 2.0**. Pick the file you exported.
2. Make or import your prop, and put it where it belongs on the Pal.
3. Give the prop **its own material** with a clear name, such as `TopHat`. This is what tells Skin Maker that it is a new part. Every extra material becomes a part of its own; the hat below has two, `TopHat` and `HatBand`.

![Cattiva in Blender with a top hat, and the hat's two materials on the right](images/guide/blender.jpg)

**Materials that work:** use the normal *Principled BSDF* with a plain color or image textures. Color, metallic, roughness, normal and emission are carried over. Patterns made with nodes, such as Noise, are not part of a glTF file, so bake them to an image first.

**UV map:** a prop in one plain color does not need one. A prop with a texture, or one you want to paint with the brush, does.

### Choose what it moves with

You usually don't have to do anything. A prop without weights is stiff, and Skin Maker makes it follow the nearest body part, or the head for something worn on it. You can change that after importing.

If the prop should bend, such as a scarf or a cape, give it weights in Blender: add an *Armature* modifier with the Pal's skeleton, and use vertex groups with the same names as the Pal's bones.

### Export from Blender

1. Select only the prop.
2. Choose **File > Export > glTF 2.0** and set the format to **glTF Binary (.glb)**.
3. Under **Include**, tick **Selected Objects**.
4. If the prop has modifiers such as Mirror or Subdivision, tick **Apply Modifiers** under **Data > Mesh**.
5. Leave **Draco Compression** and **Meshopt Compression** off, as they normally are.

You can also export everything, the Pal and the prop together. That works too, and it is the way to go when you changed both.

### Import it

Back in Skin Maker, press **Import model** on the **Files** tab and pick the file. The prop appears on the Pal, and each of its materials gets its own slot and textures.

![The top hat on Cattiva, with "Top hat" and "Hat band" listed under Added parts](images/guide/added-parts.jpg)

Under **Added parts**, **Follows** sets the body part it moves with. The prop can now be painted and resized like any other part.

### Change a prop later

To change a prop that is already on the Pal, press **Export glTF** again. The file then holds the Pal with its prop. Edit it in Blender, export **everything**, and import that file.

Importing only the prop a second time gives the message *This Pal already has a part called…*. To add a second prop, give its material a new name.

If you have not saved yet, **Reset model** removes what you imported so you can try again. It also removes unsaved paint and shape changes, and imports cannot be brought back with Undo.

## 6. Edit the Pal itself in Blender

Export, edit and import the same way, but export the whole Pal from Blender. You can move, add and delete geometry. Three rules:

- **Keep the Pal's material names**, such as `MI_PinkCat_Body`. They decide which slot each part goes back to. If you rename one, that part comes back as a new prop instead.
- **Keep the skeleton as it is.** Skin Maker uses the game's own skeleton and animations.
- **Pals with facial expressions** need their original points. On those you can only move points, not add or delete them. You can still add props. The Files tab tells you when this is the case.

Export OBJ is there for programs that cannot read glTF. It has no textures or skeleton, and cannot bring in new parts.

## 7. Edit textures in a paint program

Every texture is listed at the bottom of the **Files** tab. Press **Export PNG**, edit the picture in any paint program, then press **Replace** and pick it.

## 8. Paldeck entry

A new skin is only a new look, and most skins should stay that way. To make it a Pal of its own, open the **Paldeck** tab and tick **Give it its own Paldeck entry**.

> Skins you saved with version 2.3.2 or older keep the entry they have. Untick it there if you only wanted a new look.

![The Paldeck tab with the checkbox, number, name and text](images/guide/paldeck.jpg)

The game then treats it as a new kind of Pal, with its own number, name, stats and work levels:

- Pick the second parent it hatches from, or players have no way to get it.
- Everyone who plays together needs the mod.
- Release these Pals before you uninstall the mod.

## 9. Save, play and share

![The Save tab, with the icon, Save skin, Install into Palworld and Open folder](images/guide/save.jpg)

**Save:** turn the Pal the way you like, press **Use the current view** for the icon, then press **Save skin**. The mod now appears on the first screen under **Continue a mod**.

**Play:** close Palworld and press **Install into Palworld**. Start the game and choose the skin at the Pal Dressing Facility.

**Remove:** first set the Pals that wear the skin back to their normal look, then save and quit the game. After that, press **Uninstall**.

**Share:** press **Open folder**. The `Workshop package` folder is ready to upload to the Steam Workshop. Look at the skin in your own game first.

> Only publish models and textures you made yourself or have permission to use. If you started from someone else's mod, ask its author.

## 10. If something goes wrong

| What you see | What to do |
| --- | --- |
| Palworld was not found | press **Options** and choose its folder. In Steam, right-click Palworld and choose **Manage > Browse local files** to see where it is |
| FModel is not set up yet | press **Options** and follow the steps. If it stays that way, open FModel once more and wait until it has loaded |
| PalSchema was not found | subscribe to it in the Workshop and start the game once |
| The prop became part of the body | it uses one of the Pal's materials. Give it its own material in Blender |
| Part of the Pal turned into a prop | its material was renamed in Blender. Use the original name |
| The prop moves with the wrong body part | change **Follows** under **Added parts** |
| This Pal already has a part called… | see [Change a prop later](#change-a-prop-later) |
| That glTF file is compressed | export again from Blender with both kinds of compression off |
| The prop is plain white, without its pattern | its material uses nodes that glTF cannot hold. Bake them to an image |
| A Pal has no icon after uninstalling | it still wears the removed skin. Set it to its normal look at the Pal Dressing Facility |

Still stuck? [Open an issue](https://github.com/AdricCustoms/Palworld-Skin-Maker/issues) and say which Pal you used, what you did, and the exact message.
