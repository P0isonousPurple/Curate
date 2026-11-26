package com.projectcura.mekupgrades.mixin;

import com.projectcura.mekupgrades.CuraMekUpgrades;
import mekanism.api.Upgrade;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Mekanism hardcodes the per-machine cap of every upgrade type in the {@link Upgrade} enum
 * (speed 8, energy 8). Everything that needs the cap (upgrade slot, right-click install,
 * upgrade GUI, upgrade data kept on crafting, and the multiplier formulas in MekanismUtils,
 * which use installed / getMax()) reads it through getMax(), so overriding the return value
 * is enough.
 */
@Mixin(value = Upgrade.class, remap = false)
public abstract class UpgradeMixin {

    @Inject(method = "getMax", at = @At("RETURN"), cancellable = true)
    private void cura$raiseMax(CallbackInfoReturnable<Integer> cir) {
        Object self = this;
        if (self == Upgrade.SPEED || self == Upgrade.ENERGY) {
            cir.setReturnValue(CuraMekUpgrades.SPEED_ENERGY_MAX);
        }
    }
}
