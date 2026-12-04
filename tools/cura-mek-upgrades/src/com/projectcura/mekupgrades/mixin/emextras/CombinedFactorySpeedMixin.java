package com.projectcura.mekupgrades.mixin.emextras;

import com.projectcura.mekupgrades.CuraMekUpgrades;
import io.github.masyumero.emextras.common.tier.EMExtraFactoryTier;
import mekanism.api.Upgrade;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Evolved Mekanism Extras' combined factories (Absolute Overclocked ... Infinite Multiversal) are crafted
 * from one Mekanism Extras and one Evolved Mekanism factory but only get one or two more processes than
 * either input (12/14/16/18 vs 11/13/15/17), so combining two factories was a net loss.
 *
 * This gives them a built-in base speed multiplier per tier ({@link CuraMekUpgrades#COMBINED_SPEED}):
 * the ticks per operation are divided by it after Mekanism's speed-upgrade formula. All three factory
 * bases of the bridge (normal, More Machine, Advanced Factories) store the tier and ticksRequired under
 * the same names and recompute ticksRequired in recalculateUpgrades(SPEED).
 */
@Mixin(targets = {
        "io.github.masyumero.emextras.common.tile.factory.TileEntityEMExtraFactory",
        "io.github.masyumero.emextras.common.integration.mekmm.tile.factory.TileEntityEMExtraMoreMachineFactory",
        "io.github.masyumero.emextras.common.integration.mekaf.tile.factory.base.TileEntityEMExtraAdvancedFactoryBase"
}, remap = false)
public abstract class CombinedFactorySpeedMixin {

    // remap = false on every member, not just on @Mixin: Mixin rejects a multi-target mixin with any
    // remappable @Shadow at load ("Found a remappable @Shadow annotation"), and with required: false
    // the whole mixin was then silently dropped (1.1.0 bug).
    @Shadow(remap = false)
    public EMExtraFactoryTier tier;

    @Shadow(remap = false)
    private int ticksRequired;

    @Inject(method = "<init>", at = @At("RETURN"), remap = false)
    private void cura$applyBaseSpeed(CallbackInfo ci) {
        ticksRequired = cura$scale(ticksRequired);
    }

    @Inject(method = "recalculateUpgrades", at = @At("TAIL"), remap = false)
    private void cura$applySpeed(Upgrade upgrade, CallbackInfo ci) {
        if (upgrade == Upgrade.SPEED) {
            ticksRequired = cura$scale(ticksRequired);
        }
    }

    private int cura$scale(int ticks) {
        if (tier == null) {
            return ticks;
        }
        int i = tier.ordinal();
        double factor = i < CuraMekUpgrades.COMBINED_SPEED.length ? CuraMekUpgrades.COMBINED_SPEED[i] : 1.0;
        return Math.max(1, (int) Math.round(ticks / factor));
    }
}
