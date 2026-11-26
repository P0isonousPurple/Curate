package com.projectcura.mekupgrades;

import net.neoforged.fml.common.Mod;

/** ProjectCura helper mod: raises Mekanism's speed and energy upgrade cap (see mixin.UpgradeMixin). */
@Mod(CuraMekUpgrades.MOD_ID)
public final class CuraMekUpgrades {
    public static final String MOD_ID = "cura_mek_upgrades";

    /** Max speed / energy upgrades per machine (Mekanism default: 8). */
    public static final int SPEED_ENERGY_MAX = 24;

    public CuraMekUpgrades() {
    }
}
