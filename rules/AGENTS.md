# Barotrauma Modding Rules (v1.15.38.1+)

When working on Barotrauma (潜渊症) mods with `barotrauma-modder` / `dsh-tool-barotrauma`:

1. **Always start with `barotrauma_detect_env`** before creating or validating mods so paths, game version, and LuaCs availability are verified from the real installation.
2. **Never invent XML elements, attributes, `sourcerect`, tags, or component names from memory.** Use `barotrauma_describe_component` for official fields, verify vanilla texture `sourcerect` / sound paths / real item tags directly from `<gameDir>/Content/Items/` XMLs (e.g., `40mmgrenade` uses tag `grenade`, not `grenadeammo`), and prefer `barotrauma_gen_*` generators over hand-writing XML boilerplate.
3. **Never fabricate localization translations silently.** Run `barotrauma_scan_l10n` first, prepare proper translations, and apply them with `barotrauma_translate` (**prefer structured `entries: [{ key, text }]`** over dynamic object keys so dotted keys are never quote-wrapped by MCP hosts).
4. **Custom `ItemComponent` requires a vanilla `IBarotraumaPlugin` (1.15.30+):** `ItemComponent.Load()` only resolves built-in components and `PluginData.LoadedPluginData`. Custom weapons/projectiles/devices MUST use `barotrauma_gen_csharp(style="vanilla", template="item_component")` and register via `IItemComponentRegistrar.RegisterItemComponent<T>()` inside `Init()` — never put custom `ItemComponent` classes in legacy LuaCs `CSharp/Shared/`.
5. **Vanilla plugin metadata & service timing (1.15.38.1 verified):**
   - Compiled DLLs MUST include `Version`, `Company`/`Authors`, and `<AssemblyMetadata Include="GameVersion" Value="<version>" />`, otherwise Barotrauma rejects loading with `MissingMetadata`.
   - Call `PluginServiceProvider.GetService<T>()` inside `Init()` and clear static references in `Dispose()` — never in `static readonly` field initializers.
   - Offline local compilation on `1.15.38.1+` MUST reference `XNATypes.dll` (where `Vector2`/`Color`/`MathHelper` live) and `Lidgren.NetStandard.dll` alongside `Barotrauma.dll` / `DedicatedServer.dll` and `BarotraumaCore.dll`.
   - Note that `ItemComponent` does not have a `.Removed` property (use `item.Removed`), `PlaySound` is `#if CLIENT` only, `RangedWeapon.ReloadTimer` has a private setter, and slow `Projectile` subclasses must guard against vanilla `LinearVelocity.LengthSquared() < 25f` auto-deactivation.
6. **Always validate before packing.** Run `barotrauma_validate(gameDir=...)` before `barotrauma_pack` or `barotrauma_publish`. When adding `<Crosshair>` to a weapon, ensure `drawhudwhenequipped="true"` is set.
7. **Read-only respect for vanilla game files.** Never modify anything inside `<gameDir>/Content`; keep all mod work inside `LocalMods/<ModName>`.
8. **Prefer `<ItemExtensions>` over `<Override>`** when appending components to vanilla or third-party items (`barotrauma_gen_item_extension`).
9. **Steam Workshop & code mod caveat.** Code mods (`PluginInfo.xml`/DLLs) cannot be downloaded directly from multiplayer servers and must be published to Steam Workshop with Release builds; Workshop upload must be performed inside the game client (`Mods` -> `Publish`), and unsigned local plugins require one-time trust confirmation in-game.
