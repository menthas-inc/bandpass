package dev.bandpass

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Spec 027 AC-11, the lead's review 2026-12-03: a list is on the back stack once, and a link's screen never outlives its move to a record's own. */
@RunWith(RobolectricTestRunner::class)
class LikeNavTest {
    @get:Rule val compose = createComposeRule()
    private lateinit var nav: NavHostController

    private fun host(steps: NavHostController.() -> Unit): List<String> {
        compose.setContent {
            nav = rememberNavController()
            NavHost(nav, startDestination = "home") { composable("home") {}; composable("foryou") {}; composable("album/{id}") {}; composable(LIKE_ROUTE, LIKE_ARGS) {} }
        }
        compose.waitForIdle()
        compose.runOnUiThread { nav.steps() }
        compose.waitForIdle()
        // The stack from the bottom up, read by walking back down it.
        return compose.runOnUiThread<List<String>> {
            val seen = ArrayList<String>()
            do { val e = nav.currentBackStackEntry!!; seen.add(0, e.destination.route!!.substringBefore("/") + (e.arguments?.getString("id")?.let { "/$it" } ?: "")) } while (nav.popBackStack())
            seen
        }
    }

    @Test fun aFirstOpenPushesTheListAndAnotherListGoesOverIt() {
        assertEquals(listOf("home", "like/x", "like/y"), host { showLike("x"); showLike("y") })
    }

    /** Like this on an album from For you, its page opened from the list, Like this there for the same album: one screen of that list, not two. */
    @Test fun aListAskedForAgainFromAScreenOverItIsOnTheStackOnce() {
        assertEquals(listOf("home", "foryou", "like/x"), host { navigate("foryou"); showLike("x"); navigate("album/1"); showLike("x") })
    }

    /** The list asked for again is not the topmost list: the one over it goes too, and the right one is left. */
    @Test fun aListAskedForAgainFromUnderAnotherListIsOnTheStackOnce() {
        assertEquals(listOf("home", "like/x"), host { showLike("x"); showLike("y"); navigate("album/1"); showLike("x") })
    }

    @Test fun theListOnTopAskedForAgainStaysOneScreen() {
        assertEquals(listOf("home", "like/x"), host { showLike("x"); showLike("x") })
    }

    /** A pasted link whose seed has a record already: its screen gives way to that record's, which is on the stack once whether or not it was there. */
    @Test fun aLinksScreenGivesWayToItsSeedsOwnList() {
        assertEquals(listOf("home", "like/x"), host { showLike("m"); showLike("x", from = "m") })
    }

    @Test fun aLinksScreenGivesWayToItsSeedsOwnListFurtherDownTheStack() {
        assertEquals(listOf("home", "like/x"), host { showLike("x"); navigate("album/1"); showLike("m"); showLike("x", from = "m") })
    }
}
