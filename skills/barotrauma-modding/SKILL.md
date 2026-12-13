---
name: barotrauma-modding
description: >-
  Workflow and tool guide for creating, editing, validating, localizing, and
  packaging Barotrauma (潜渊症 1.15.38.1+) mods using the 18 barotrauma_* MCP
  tools. Use when the user wants to detect their Barotrauma environment, create
  a new mod, generate items/weapons/tools/item-extensions/afflictions/characters/
  events/Lua/C# native plugins (IBarotraumaPlugin & custom ItemComponents),
  translate localization keys, validate XML/assets, or pack a mod for Workshop.
---

# Barotrauma Modding Workflow (v1.15.38.1+)

Use the 18 `barotrauma_*` tools exposed by `dsh-tool-barotrauma` / `barotrauma-modder` instead of hand-writing Barotrauma XML, `filelist.xml`, and `.NET 8` plugin boilerplate.

For full parameter tables, design rules, and troubleshooting notes, read [功能说明.md](./references/功能说明.md).

## Standard 5-Stage Pipeline

1. **Detect & Plan**
   - `barotrauma_detect_env`: Inspect Steam libraries, game version, `LocalMods`, Workshop `LuaCsForBarotrauma` (`2559634234`), and installed mods (distinguishes `Native C#` via `PluginInfo.xml` and `LuaCs C#` via `CSharp/`).
   - `barotrauma_plan`: Generate a structured creation plan and filelist outline before writing files.
   - `barotrauma_create_mod`: Scaffold `<modDir>` with `filelist.xml` (supports `1.15.30+` `<Dependency>`), `Items/`, `Events/`, `Localization/`, `Characters/`, `Lua/Autorun/`, and native C# (`vanilla` default) / LuaCs folders.

2. **Generate Content XML**
   - `barotrauma_gen_item`: Supports `weapon_ranged` (auto-generates matching condition-based Magazine with exact-shot `<Conditional condition="gt 0.1" />` + Round), `weapon_melee`, `ammo`, `consumable`, `equipment`, `material`, and `tool`.
   - `barotrauma_gen_item_extension`: Generates `1.15+` non-overriding `<ItemExtensions><Extension ...>` so mods stack cleanly.
   - `barotrauma_gen_affliction` / `barotrauma_gen_character` / `barotrauma_gen_event`.
   - `barotrauma_describe_component`: Query all 85 official item components and 609 attributes before editing XML.

3. **Scripts & Native C# Plugins (1.15.38.1+)**
   - `barotrauma_gen_lua`: Generates `Lua/Autorun/init.lua` with mod-prefixed `Hook.Add(...)` and `CLIENT`/`SERVER` guards.
   - `barotrauma_gen_csharp`: Defaults to `style="vanilla"` (`IBarotraumaPlugin` + `.NET 8` `PluginSrc/` + `PluginInfo.xml`), supporting:
     - `template="item_component"` + `componentName` + `baseComponent`: Scaffolds a custom `ItemComponent` registered via `IItemComponentRegistrar.RegisterItemComponent<T>()` inside `Init()` (required on 1.15.30+ because `ItemComponent.Load()` ignores legacy LuaCs `CSharp/Shared/`).
     - `referenceMode="local"` + `gameDir`: Offline compilation referencing local game DLLs including `XNATypes.dll` and `Lidgren.NetStandard.dll`, with automatic `GameVersion` / `Company` / `Version` assembly metadata injection so plugins never hit `MissingMetadata`.
     - `platforms`: Optionally restrict `PluginInfo.xml` to built platforms (e.g. `["Windows"]`).

4. **Localization & Name Conversion**
   - `barotrauma_scan_l10n`: Lists missing localization keys per language.
   - `barotrauma_translate`: Writes caller-supplied translations into canonical `Localization/<Language>.xml` (e.g., `SimplifiedChinese.xml`, `English.xml`) without overwriting existing keys in the target locale. **Prefer `entries: [{ key, text }]`** to avoid MCP host quote-wrapping on dotted keys.
   - `barotrauma_convert_names`: Converts XML tags/attributes/enums between English and Chinese (205 tags / 597 attrs / 432 values).

5. **Validate, Pack & Publish**
   - `barotrauma_gen_icon`: Generates item/event PNG icons via Pollinations.
   - `barotrauma_validate`: Checks `filelist.xml`, strict XML structure (including malformed tags in gaps), duplicate identifiers, `%ModDir%/...`, `%ModDir:<dep>%/...`, and `Content/...` assets, native plugin DLL metadata (`GameVersion`/`Company`), custom components misplaced in `CSharp/`, crosshair `drawhudwhenequipped`, and localization gaps.
   - `barotrauma_pack` / `barotrauma_publish`: Produces distributable `.zip` and Workshop upload checklist.
