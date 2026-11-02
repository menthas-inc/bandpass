package dev.bandpass.play

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** AC-31: only Android Auto and the system's own media controls may browse or press anything of ours. */
class ControllerGateTest {
    private val own = "dev.bandpass"

    @Test fun anUnknownPackageIsRefused() {
        assertFalse(ControllerGate.admits("com.example.spy", own, trusted = false))
    }

    @Test fun ourAppTheCarAndTheSystemAreAdmitted() {
        assertTrue(ControllerGate.admits(own, own, trusted = false))
        assertTrue(ControllerGate.admits("com.google.android.projection.gearhead", own, trusted = false))
        assertTrue(ControllerGate.admits("com.google.android.carassistant", own, trusted = false))
        // Assistant's "play … on Bandpass" arrives from the Google app (seen on the head unit, 2026-11-02).
        assertTrue(ControllerGate.admits("com.google.android.googlequicksearchbox", own, trusted = false))
        assertTrue(ControllerGate.mayBrowse("com.google.android.googlequicksearchbox", own))
        assertTrue(ControllerGate.admits("com.android.systemui", own, trusted = true))
    }

    @Test fun aTrustedThirdPartyMayControlButNeitherBrowseNorAct() {
        // A notification listener counts as trusted to Media3: play and pause, but not the person's lists or wishlist.
        assertTrue(ControllerGate.admits("com.example.listener", own, trusted = true))
        assertFalse(ControllerGate.mayBrowse("com.example.listener", own))
        assertFalse(ControllerGate.mayAct("com.example.listener", own))
        assertTrue(ControllerGate.mayBrowse("com.google.android.projection.gearhead", own))
        assertTrue(ControllerGate.mayAct("com.google.android.projection.gearhead", own))
        assertTrue(ControllerGate.mayAct("com.android.systemui", own))
    }
}
