# Changelog

## 0.2 - Airplanes and Artifacts
- The Mekanism: More Machine Replicator can no longer copy every ingot and ore. It still copies stone, logs, planks, the common metal and alloy ingots (iron, gold, copper, aluminum, lead, nickel, osmium, silver, tin, uranium, zinc, steel, bronze, brass, constantan, electrum, invar) and their ores plus coal, redstone and lapis ore. Neutronium, the Allthemodium metals, netherite and gems are off the list
- The Mekanism: More Machine Large Wind Generator is disabled (no recipe, hidden in JEI): it made up to 1.5M FE/t without fuel
- The Mekanism: More Machine Planting Station now grows Mystical Agriculture seeds into 1 essence per cycle (was 5 to 1 by tier), and higher-tier seeds use more Nutrient Solution: 5 / 10 / 20 / 40 / 80 mB per tick for tiers 1 to 5. The seed still isn't used up
- New chapter 3 sub-chapter Mekanism: More Machines: 19 quests through the Recycler and Scrap, CNC machines and the Presser, Nutrient Solution and the Planting Station, the 16 new factory types, Large machines and generators, wireless charging and transmission, and UU Matter up to the Replicators. It unlocks with Steel Casing
- New chapter 3 sub-chapter Mekanism: Evolved: 51 quests through Evolved Mekanism's Overclocked, Quantum, Dense and Multiversal tiers, the APT, Better Gold, Plaslitherite, Noctis Rozuli machines, the higher Thermal Evaporation tiers, and the hybrid tiers that mix them with Mekanism: Extras. It unlocks with Ultimate Components
- The Mekanism: Extras factory quest no longer says the other factory types are missing: Mekanism: More Machine adds 16 more, with Extras tiers
- Fusion Reactor ponder: the ignition chapter now says how much energy the laser shot needs (at least 400 MFE / 400,000,000 FE in one shot), how to fire the Laser Amplifier (redstone Normal + a signal, or Ignored with Min set to 400000000) and that the controller needs a full Hohlraum
- Added **Carry On**: sneak + right-click with empty hands to pick up chests (with their contents) and passive mobs such as animals and villagers. Tech machines, multiblock parts, storage networks, spawners, vaults, Lootr chests, graves, boss blocks and Create Aeronautics blocks are blacklisted to prevent dupes and progression skips; players can't be picked up
- Added **Relics** and **Artifacts**: wearable treasures you find in loot chests (artifacts also come from suspicious sand and gravel, mobs and mimics) and wear in Curios slots. With Reliquified Artifacts every artifact is a relic too: research its abilities with experience, level it up by using it and rank it up by shattering duplicates. Reliquified Ars Nouveau and Reliquified Iron's Spells 'n Spellbooks add more relics to those mods' structures
- New Gear chapter Relics & Artifacts: 16 quests through finding relics in the Overworld, Nether and End, researching and ranking them up, the Ars Nouveau and Iron's Spells relics, a full set of artifacts, charms and bracelets, mimics and Mimi-Dust. It unlocks with Iron Armor in chapter 1
- Added **Create Aeronautics** (with its physics library Sable): build airships, helicopters, hot air balloons, cars and tunnel borers that fly, fall and crash with real physics
- New chapter 2 sub-chapter Sky's the Limit: 34 quests through Create Aeronautics, from the Physics Assembler through propellers, gyroscopes, hot air balloons, Levitite, flight controls, engines, Offroad wheels and ropes to a maiden voyage. It unlocks with Sequenced Assembly
- Fixed: an Akashic Tome with a broken (empty) book entry no longer gets its owner kicked from the server with "Failed to encode packet". The pack now removes empty entries from tomes automatically
- Added **Immersive UI** (client-side): smoother hotbar selector, wobbling carried items with a particle trail for rare items, hover scaling and floating matching items in inventories. Every effect can be turned off in its config

## 0.1.11
- Renamed the German Second Sight chapter and its completion quest to "Erz- und Beutesicht" to better describe the vision potions
- German quest book: every chapter is translated (first draft, still being reviewed). Items from mods without a German translation keep their English names, so you can still find them in JEI
- German names for the pack's own items (chapter items, Curatio ingots and blocks, Infused Gold Ingot, ponder items) and German trivia for the Hostile Neural Networks boss models
- German ponder scenes: every scene of the pack (Mekanism multiblocks and ore line, Data Center, Pressure Chamber, Integrated Dynamics storage and menril, Curatio assembly) has German text, titles and categories. The Curatio scenes now show the ingredient names the way the game does, so they follow your language too
- Fixed the Ponder text helper failing to load in client scripts
- Avaritia's Ultimate Stew now takes one of every raw fruit, berry, vegetable and mushroom in the pack (45, from vanilla and 9 mods), and Cosmic Meatballs one of every raw meat and fish (19, from vanilla and 5 mods). Processed and golden foods, grains and non-food plants were taken out
- Fixed: the combined Mekanism factories (Evolved Mekanism Extras) now really run 2x / 3x / 4x / 5x faster. In 0.1.10 the bonus was shown in the tooltip but never applied

## 0.1.10
- Mekanism machines now take up to 24 Speed and 24 Energy Upgrades (was 8). Each upgrade does less, but a full set is now 50x instead of 10x
- Combined Mekanism factories (Evolved Mekanism Extras, Absolute Overclocked to Infinite Multiversal) now run 2x / 3x / 4x / 5x faster than other factories, so merging two factories is worth it (shown in the tooltip)
- Evolved Mekanism alloys cost more infuse: Hypercharged 80 Uranium (was 20), Singular 160 Better Gold (was 20), Exoversal 200 Plaslitherite (was 20)
- Mekanism: More Machine silver ore and Create: Nuclear lead and uranium ore no longer generate (All The Ores already has them). Create: Nuclear thorium and nitrate ore still generate
- Default keybinds: Jetpack Engine Toggle is now G; Group Management (voice chat), Crafting on a Stick, Curios inventory and Neo Vitae's Edit HUD Layout are unbound so they don't clash with the gadget menu, jetpack and voice chat settings keys
- New ponder scene for the Hostile Neural Networks Data Center (press W on the Data Center or an IO Port)
- New ponder scenes for menril processing, by hand and automated (press W on a Squeezer, Drying Basin, their mechanical versions or a Menril Log)
- New ponder scene for the PneumaticCraft Pressure Chamber (press W on a Pressure Chamber Wall, Glass, Valve or Interface)
- New ponder scene for a simple Integrated Dynamics storage network (press W on an Item Interface or Storage Terminal)
- New ponder scenes for the Curatio I and II sequenced assembly line (press W on a Curatio I or II ingot, or its incomplete version)
- The Multibuilder Tool can now build the Data Center shell and the PneumaticCraft Pressure Chamber (5x5x5)
- New quest chapter 4, Get some ME Time: 38 quests through Applied Energistics 2, from finding a meteorite to autocrafting, wireless terminals, quantum bridges and Spatial IO. It unlocks with your first Fission Reactor in chapter 3, and the chapter 3 logo next to the reactor now opens it (I GOT THE POWER! moved one spot up)
- Four new chapter 4 sub-chapters: AE2: Beyond (MEGA cells and CPUs up to 256M, wireless terminals, infinite range, ME Requester), ME Meets Mekanism (chemical cells, chemical buses and P2P, Mekanism factories and the 5x ore line run by ME, fission fuel and waste), Autocrafting Everywhere (pattern providers on Create, Powah, Industrial Foregoing, PneumaticCraft, Actually Additions and Mystical Agriculture machines, Curatio I-IV on request) and Mob Farm Automation (Mob Grinding Utils, spawner runes, drops and XP into ME)
- Added Blocks of Curatio I-VIII: craft 9 Curatio Ingots into a block and back. They work as beacon bases
- New multiblock machines (Masterful Machinery), each with its own quest row in the new chapter 4 sub-chapter Curator's Machines: the Alloy Kiln (all nine ATO alloys straight from ingots, on Create rotation and lava), the Arcane Infuser (automates every Apothic infusion, attuned resources and Infused Gold, paid in Fluid XP and Source), the Stellar Crucible (Nether Stars from Wither Skeleton Skulls, Soul Sand, Polonium and FE) and the Sanguine Press (Neo Vitae's Essentia Vitae from flesh and FE; built around two Blocks of Curatio V)
- New block: Block of Tabula Aetherea (9 Tabula Aetherea)
- The Multibuilder Tool can now build all four Curator's Machines (Alloy Kiln, Arcane Infuser, Stellar Crucible, Sanguine Press), controller and hatches included. The Arcane Infuser is built with plain Endshelves and a vanilla Enchanting Table

## 0.1.9
- Server pack: Cooking for Blockheads, Factory Blocks, Sophisticated Core, Sophisticated Backpacks and No Chat Reports are downloaded from Modrinth the first time the server starts (CurseForge doesn't allow them in the server pack)
- Added Applied Mekanistics: store Mekanism chemicals in ME networks (also enables MEGA Cells chemical cells)
- Added Hostile Neural Networks data models for L_Ender's Cataclysm bosses (Ender Golem, Ender Guardian, Netherite Monstrosity, Ignis, The Harbinger, The Leviathan, Ancient Remnant, Maledictus, Scylla) and Bosses of Mass Destruction bosses (Night Lich, Void Blossom, Obsidilith, Nether Gauntlet)
- Allthemodium alloy ingots can now be crafted by combining one ingot of each of their two metals
- Added Evolved Mekanism: five more machine tiers past Ultimate (Overclocked to Creative), the APT, Alloyer, Chemixer, molten metal processing and new tools
- Added Mekanism: More Machine: more Mekanism machines and factories, and the matching Evolved Mekanism Extras factories can now be crafted
- Added Evolved Mekanism Extras: combined factory tiers that merge Mekanism Extras and Evolved Mekanism (Absolute Overclocked to Infinite Multiversal)
- Bronze, Brass, Constantan, Electrum and Invar can be made in the Mekanism Combiner
- Enderium, Lumium and Signalum can be made in the Evolved Mekanism Alloyer
- Added PneumaticCraft: Repressurized: compressed-air tech with pressure chambers, plastic, pneumatic armor and programmable drones
- Curatio Ingots I-VIII can now be made, each tier in a different mod (Create, PneumaticCraft, Mystical Agriculture, Neo Vitae, Mekanism, Avaritia)
- New item: Infused Gold Ingot, an Attuned Gold Ingot infused again in the enchanting table
- The Prism instance now uses the Curate logo as its icon

## 0.1.8
- Added Iris Shaders
- Added Complementary Reimagined (off by default)
- Modded ores now glow
- New pack logo
- Infinity Ingot recipe uses Curatio ingots (test)
- Removed Snow Side Texture
- Mekanism multiblock ponders now point to the Multibuilder Tool
- CurseForge version: No Chat Reports isn't included (it's no longer on CurseForge)
