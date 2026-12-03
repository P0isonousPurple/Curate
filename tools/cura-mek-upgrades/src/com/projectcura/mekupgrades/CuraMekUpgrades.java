package com.projectcura.mekupgrades;

import net.neoforged.fml.common.Mod;

/**
 * ProjectCura helper mod: raises Mekanism's speed and energy upgrade cap (see mixin.UpgradeMixin) and gives
 * Evolved Mekanism Extras' combined factories a built-in speed bonus (see mixin.emextras.CombinedFactorySpeedMixin).
 */
@Mod(CuraMekUpgrades.MOD_ID)
public final class CuraMekUpgrades {
    public static final String MOD_ID = "cura_mek_upgrades";

    /** Max speed / energy upgrades per machine (Mekanism default: 8). */
    public static final int SPEED_ENERGY_MAX = 24;

    /**
     * Built-in base speed of Evolved Mekanism Extras' combined factories, indexed by EMExtraFactoryTier
     * ordinal: Absolute Overclocked, Supreme Quantum, Cosmic Dense, Infinite Multiversal
     * (see mixin.emextras.CombinedFactorySpeedMixin). Keep the KubeJS tooltip in
     * kubejs/client_scripts/tooltips/mekanism.js in sync.
     */
    public static final double[] COMBINED_SPEED = {2.0, 3.0, 4.0, 5.0};

    public CuraMekUpgrades() {
    }
}
