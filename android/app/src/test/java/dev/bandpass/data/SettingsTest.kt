package dev.bandpass.data

import androidx.test.core.app.ApplicationProvider
import dev.bandpass.feed.Order
import dev.bandpass.feed.Range
import dev.bandpass.feed.Selection
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** AC-11: the chosen order, range and filters are remembered across launches. */
@RunWith(RobolectricTestRunner::class)
class SettingsTest {
    @Test fun theSelectionIsRemembered() = runTest {
        val chosen = Selection(order = Order.Supporters, reversed = true, range = Range.Week, notOwned = true, fansOff = setOf(5, 6), otherOff = true)
        Settings(ApplicationProvider.getApplicationContext()).selection(chosen)
        assertEquals(chosen, Settings(ApplicationProvider.getApplicationContext()).selection.first())
    }

    // The person's call after S1 (2026-11-02): a week, not everything held.
    @Test fun theFeedOpensOnTheLastSevenDaysIncludingASelectionSavedBeforeTheChange() {
        assertEquals(Range.Week, Selection().range)
        // Slice B never wrote the default range, so a saved selection takes the new one.
        assertEquals(Range.Week, Json.decodeFromString(Selection.serializer(), """{"order":"Supporters"}""").range)
    }
}

/** Spec 036 AC-8: the choice "Albums start on" is kept for each list, across restarts, and the radios have one setting. */
@RunWith(RobolectricTestRunner::class)
class StartSettingsTest {
    private fun settings() = Settings(ApplicationProvider.getApplicationContext())

    @Test fun eachListKeepsItsOwnChoiceAndStartsWhereItsDefaultIs() = runTest {
        val before = settings().starts.first()
        assertEquals(dev.bandpass.feed.Start.Fit, before[dev.bandpass.feed.PickList.Like]); assertEquals(dev.bandpass.feed.Start.Taste, before[dev.bandpass.feed.PickList.ForYou])
        assertEquals(dev.bandpass.feed.Start.Featured, before[dev.bandpass.feed.PickList.Artist])
        settings().start(dev.bandpass.feed.PickList.Feed, dev.bandpass.feed.Start.First)
        settings().start(dev.bandpass.feed.PickList.Like, dev.bandpass.feed.Start.Featured)
        val after = settings().starts.first()                                               // a new Settings: across a restart
        assertEquals(dev.bandpass.feed.Start.First, after[dev.bandpass.feed.PickList.Feed]); assertEquals(dev.bandpass.feed.Start.Featured, after[dev.bandpass.feed.PickList.Like])
        assertEquals(dev.bandpass.feed.Start.Featured, after[dev.bandpass.feed.PickList.Owned]); assertEquals(dev.bandpass.feed.Start.Taste, after[dev.bandpass.feed.PickList.ForYou])
        // The filters' Reset is the selection's: it leaves the choice alone.
        settings().selection(Selection()); assertEquals(dev.bandpass.feed.Start.First, settings().starts.first()[dev.bandpass.feed.PickList.Feed])
        // A choice a list does not offer (Best fit on For you) reads as its default.
        settings().start(dev.bandpass.feed.PickList.ForYou, dev.bandpass.feed.Start.Fit); assertEquals(dev.bandpass.feed.Start.Taste, settings().starts.first()[dev.bandpass.feed.PickList.ForYou])
    }

    /** AC-8: "never chosen" is told from "chose Featured"; both show Featured. */
    @Test fun aListNeverChosenOnIsToldFromOneThatChoseTheDefault() = runTest {
        assertEquals(emptySet<dev.bandpass.feed.PickList>(), settings().chosen.first())
        settings().start(dev.bandpass.feed.PickList.Artist, dev.bandpass.feed.Start.Featured)
        assertEquals(setOf(dev.bandpass.feed.PickList.Artist), settings().chosen.first())
        assertEquals(dev.bandpass.feed.Start.Featured, settings().starts.first()[dev.bandpass.feed.PickList.Artist])
        assertEquals(dev.bandpass.feed.Start.Featured, settings().starts.first()[dev.bandpass.feed.PickList.Fan])
    }

    @Test fun theRadiosHaveOneSettingAndItsDefaultIsDefault() = runTest {
        assertEquals(dev.bandpass.feed.RadioStart.Default, settings().radioStart.first())
        settings().radioStart(dev.bandpass.feed.RadioStart.Close)
        assertEquals(dev.bandpass.feed.RadioStart.Close, settings().radioStart.first())
    }
}
