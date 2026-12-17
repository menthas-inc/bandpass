package dev.bandpass.play

import dev.bandpass.sync.RemoteDo
import dev.bandpass.sync.RemoteEvent.Body
import dev.bandpass.sync.RemoteReply
import dev.bandpass.sync.RemoteState
import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import dev.bandpass.play.RemoteLink.Role
import dev.bandpass.play.RemoteLink.Why

/** 038 B3: this device as the player. What it posts, the presses it does, and the ones it drops. */
class RemoteLinkTest {
    private val three = listOf(ref(1), ref(2), ref(3))
    private fun ids(q: List<TrackRef>?) = q?.map { it.trackId }
    private fun gone() = RemoteState(player = null)
    private fun Lane.playing(): Lane { asPlayer(); local.userStart(three, "S"); local.sound(); quiet(); send(Body.Beat); return this }
    private fun run(f: suspend TestScope.() -> Unit) = runTest { f() }

    @Test fun aStartByThePersonClaimsWithTheWholeQueueAndASoundIsAPlainPost() = run {
        val l = Lane(this); l.connect(); l.state(gone())
        l.local.userStart(three, "Playing from your feed"); l.quiet()
        val first = l.net.posts.first()
        assertTrue(first.claim); assertEquals(listOf<Long>(1, 2, 3), ids(first.queue)); assertEquals(0, first.index); assertFalse(first.sounding)
        assertEquals(Role.Player, l.role())
        val n = l.net.posts.size
        l.local.sound(); l.quiet()
        val last = l.net.posts.last()
        assertEquals(n + 1, l.net.posts.size); assertFalse(last.claim); assertNull(last.queue); assertTrue(last.sounding); assertEquals(first.v, last.v)
        assertTrue(l.net.posts.drop(1).all { !it.claim && it.queue == null })
    }

    @Test fun changesInOneTurnAreOnePostAndAQueueChangeRaisesVByOne() = run {
        val l = Lane(this); l.asPlayer(); l.local.userStart(three, "S"); l.quiet()
        val n = l.net.posts.size; val v = l.net.posts.last().v
        l.local.seek(30_000); l.local.next(); l.local.pause(); l.quiet()
        assertEquals(n + 1, l.net.posts.size)
        assertTrue(l.net.posts.last().index == 1 && l.net.posts.last().v == v && l.net.posts.last().queue == null)
        l.local.remove(2); l.quiet()
        assertTrue(l.net.posts.last().v == v + 1 && l.net.posts.last().queue?.size == 2)
    }

    @Test fun aTrackThatChangesByItselfIsAPlainPostNotAClaim() = run {
        val l = Lane(this); l.asPlayer(); l.local.userStart(three, "S"); l.local.sound(); l.quiet()
        l.local.advance(); l.quiet()
        assertTrue(l.net.posts.last().index == 1 && !l.net.posts.last().claim)
    }

    @Test fun restoringTheSavedQueueAtLaunchClaimsNothing() = run {
        val l = Lane(this); l.connect(); l.local.restore(three, 1); l.quiet()
        assertEquals(0, l.net.posts.size); assertEquals(Role.None, l.role())
    }

    @Test fun aDeviceThatIsNotThePlayerAndNotSoundingPostsNothing() = run {
        val l = Lane(this); l.local.restore(three); l.asRemote()
        val posts = l.net.posts.size
        l.local.seek(9_000); l.local.next(); l.quiet()
        assertEquals(posts, l.net.posts.size)
    }

    @Test fun everyConnectionsFirstPostCarriesTheWholeQueueAndSoDoesOneAfterNoPlayerWhileItSounds() = run {
        val l = Lane(this); l.asPlayer(); l.local.userStart(three, "S"); l.local.sound(); l.quiet()
        val n = l.net.posts.size
        l.net.close(); l.quiet(); l.advance(1_000)
        assertEquals(2, l.net.opens)
        l.state(RemoteState(player = "Android", you = true))
        assertTrue(l.net.posts.size > n && l.net.posts[n].queue?.size == 3)
        val m = l.net.posts.size
        l.state(RemoteState(player = null, fresh = true))
        assertTrue(l.net.posts.size > m && l.net.posts[m].queue?.size == 3 && l.net.posts[m].sounding)
    }

    @Test fun oneIsInFlightAtATimeAndTheNewestStateWins() = run {
        val l = Lane(this); l.asPlayer(); l.local.userStart(three, "S"); l.quiet()
        val n = l.net.posts.size
        val gate = CompletableDeferred<Unit>(); l.net.hold = gate
        l.local.seek(10_000); l.quiet()
        assertEquals(n + 1, l.net.posts.size)
        l.local.seek(20_000); l.quiet(); l.local.seek(30_000); l.quiet()
        assertEquals(n + 1, l.net.posts.size)
        gate.complete(Unit); l.net.hold = null; l.quiet()
        assertTrue(l.net.posts.size == n + 2 && l.net.posts.last().positionMs == 30_000L)
    }

    @Test fun aConflictPausesWhatSoundsAndMakesItTheOthersRemote() = run {
        val l = Lane(this); l.connect(); l.state(gone())
        l.net.reply = RemoteReply.Conflict("Mac")
        l.local.userStart(three, "S"); l.local.sound(); l.quiet()
        assertTrue(!l.local.wantsToPlay && l.role() == Role.Remote("Mac")); assertEquals(listOf("Paused · now playing on Mac"), l.said)
    }

    @Test fun lostFromTheServerPausesAndMakesItTheNewPlayersRemote() = run {
        val l = Lane(this); l.asPlayer(); l.local.userStart(three, "S"); l.local.sound(); l.quiet()
        l.send(Body.Lost("Mac"))
        assertTrue(!l.local.wantsToPlay && l.role() == Role.Remote("Mac")); assertEquals(listOf("Paused · now playing on Mac"), l.said)
    }

    // ---- Presses

    @Test fun aPressIsDoneAndAnsweredAtOnceAndAPauseIsSaid() = run {
        val l = Lane(this).playing()
        l.press("p1", RemoteDo.Pause)
        assertTrue(!l.local.wantsToPlay && l.net.posts.last().did == "p1" && !l.net.posts.last().no); assertEquals(listOf("Paused from Mac"), l.said)
        l.press("p2", RemoteDo.Play)
        assertTrue(l.local.wantsToPlay && l.net.posts.last().did == "p2"); assertEquals("Playing from Mac", l.said.last())
    }

    @Test fun aPressSixSecondsLateDoesNothingAndOneAfterALongSleepIsDone() = run {
        val l = Lane(this).playing()
        l.press("late", RemoteDo.Next, late = 6_000)
        assertTrue(l.local.index == 0 && l.net.posts.last().did == null)
        l.press("edge", RemoteDo.Next, late = 4_900)
        assertEquals(1, l.local.index)
        l.advance(3_600_000); l.send(Body.Beat)                                 // a clock that runs through sleep: both clocks moved
        l.press("after", RemoteDo.Next)
        assertEquals(2, l.local.index)
    }

    @Test fun theSameIdTwiceIsDoneOnce() = run {
        val l = Lane(this).playing()
        l.press("x", RemoteDo.Next); l.press("x", RemoteDo.Next)
        assertEquals(1, l.local.index)
    }

    @Test fun aChangeNamingAnOldQueueIsRefusedWithNoAndLeavesTheQueue() = run {
        val l = Lane(this).playing()
        val v = l.net.posts.last().v
        l.press("old", RemoteDo.Remove(v + 5, 1))
        assertTrue(l.local.queue.size == 3 && l.net.posts.last().did == "old" && l.net.posts.last().no)
        l.press("new", RemoteDo.Remove(v, 1))
        assertTrue(ids(l.local.queue) == listOf<Long>(1, 3) && !l.net.posts.last().no)
    }

    @Test fun eachStartingPressReachesThePlayer() = run {
        val l = Lane(this).playing()
        l.press("a", RemoteDo.Add(listOf(ref(7)), true)); assertEquals(listOf<Long>(1, 7, 2, 3), ids(l.local.queue))
        l.press("b", RemoteDo.Add(listOf(ref(8)), false)); assertEquals(8L, ids(l.local.queue)!!.last())
        l.press("c", RemoteDo.Start(SavedQueue("S2", listOf(ref(9)), 0, 0)))
        assertTrue(ids(l.local.queue) == listOf<Long>(9) && l.local.source == "S2" && !l.net.posts.last().claim)
    }

    // ---- Moving the music away

    @Test fun aYieldPausesAnswersWithItsPlaceAndPlaysOnWhenNobodyClaims() = run {
        val l = Lane(this).playing()
        l.local.positionMs = 42_000; l.advance(1_000)
        l.press("y", RemoteDo.Yield)
        val a = l.net.posts.last()
        assertTrue(!l.local.wantsToPlay && a.did == "y" && !a.sounding && a.positionMs == 42_000L && a.plays == 1)
        l.advance(4_900); assertFalse(l.local.wantsToPlay)
        l.advance(200)
        assertTrue(l.local.wantsToPlay && l.role() == Role.Player)
    }

    @Test fun aYieldThatWasClaimedStaysPausedAndGivesUpWhatItPlayed() = run {
        val l = Lane(this).playing()
        l.advance(4_000)
        l.press("y", RemoteDo.Yield); l.local.sound(false)
        assertTrue(l.net.posts.last().heard)
        l.send(Body.Lost("Mac"))
        l.advance(10_000)
        assertTrue(!l.local.wantsToPlay && l.role() == Role.Remote("Mac") && "Paused · now playing on Mac" !in l.said); assertEquals(1, l.local.handed)
    }

    @Test fun aYieldOfPausedMusicDoesNotPlayItOn() = run {
        val l = Lane(this).playing()
        l.press("p", RemoteDo.Pause); l.press("y", RemoteDo.Yield)
        l.advance(6_000)
        assertFalse(l.local.wantsToPlay)
    }

    // ---- 038 B5: Switch here and Carry on here

    private fun answer(l: Lane, index: Int = 1, positionMs: Long = 42_000, plays: Int = 1, playedS: Int = 30, heard: Boolean = true, no: Boolean = false) =
        l.state(Lane.st("Pixel 9", index = index, positionMs = positionMs, sounding = false, did = l.net.pressIds.last()).copy(plays = plays, playedS = playedS, heard = heard, no = no))

    @Test fun switchHereAsksTheOtherToLetGoAndStartsOnlyOnItsAnswerAtItsPlace() = run {
        val l = Lane(this); l.asRemote(queue = three, index = 1)
        val move = async { l.link.takeHere() }; l.quiet()
        assertTrue(l.net.presses.toList() == listOf(RemoteDo.Yield) && l.link.moving.value && l.local.queue.isEmpty() && l.net.posts.isEmpty())
        answer(l); move.await(); l.quiet()
        assertTrue(ids(l.local.queue) == listOf<Long>(1, 2, 3) && l.local.index == 1 && l.local.wantsToPlay && !l.link.moving.value && l.role() == Role.Player)
        assertEquals(42_000L, l.local.starts.first().q.positionMs); assertEquals(Moved(1, 30, true), l.local.starts.first().moved)
        assertTrue(l.net.posts.first().claim && l.net.posts.first().queue?.size == 3 && l.net.posts.first().index == 1)       // claimed before the track has loaded
    }

    @Test fun pausedMusicMovesAndStaysPaused() = run {
        val l = Lane(this); l.asRemote(queue = three, index = 2, sounding = false)
        val move = async { l.link.takeHere() }; l.quiet(); answer(l, 2, 7_000, 0, 0, false); move.await(); l.quiet()
        assertTrue(l.local.index == 2 && !l.local.wantsToPlay && l.local.positionMs == 7_000L && "play" !in l.local.calls && l.role() == Role.Player)
        assertTrue(l.net.posts.first().claim && !l.net.posts.first().sounding)
    }

    @Test fun aBareOutsidePlayWhileRemoteTakesTheMusicHereAndAPlayAsThePlayerDoesNot() = run {
        val l = Lane(this); l.asRemote(queue = three, index = 1)
        assertTrue(l.link.playByOther()); l.quiet()                                                  // the lock screen's play
        assertTrue(l.net.presses.toList() == listOf(RemoteDo.Yield) && l.local.queue.isEmpty())
        val p = Lane(this); p.asPlayer(); p.local.userStart(three, "S"); p.quiet()
        assertFalse(p.link.playByOther()); assertEquals(0, p.net.presses.size)
    }

    @Test fun aRefusedOrUnansweredOrUnreachableYieldLeavesTheMusicWhereItIs() = run {
        val words = "Couldn't move the music here. It's still on Pixel 9."
        val refused = Lane(this); refused.asRemote(queue = three)
        val a = async { refused.link.takeHere() }; refused.quiet(); answer(refused, no = true); a.await()
        assertTrue(refused.said == listOf(words) && refused.role() == Role.Remote("Pixel 9") && refused.local.queue.isEmpty() && !refused.link.moving.value)
        val silent = Lane(this); silent.asRemote(queue = three)
        val b = async { silent.link.takeHere() }; silent.quiet(); silent.advance(5_100); b.await()
        assertTrue(silent.said == listOf(words) && silent.role() == Role.Remote("Pixel 9") && silent.local.queue.isEmpty())
        val busy = Lane(this); busy.asRemote(queue = three); busy.net.pressReply = RemoteReply.Conflict(null)
        val c = async { busy.link.takeHere() }; busy.quiet(); c.await()
        assertTrue(busy.said == listOf(words) && busy.local.queue.isEmpty())
    }

    @Test fun carryOnHereStartsTheQueueAtTheLastPlaceAndTakesNothingAlong() = run {
        val l = Lane(this); l.asRemote(queue = three, index = 1, positionMs = 41_000)
        l.state(RemoteState(player = null, was = "Pixel 9"))
        assertEquals(Role.Quiet("Pixel 9", Why.Over), l.role())
        l.link.takeHere(); l.quiet()
        assertTrue(l.net.presses.isEmpty() && ids(l.local.queue) == listOf<Long>(1, 2, 3) && l.local.index == 1 && l.local.wantsToPlay && l.role() == Role.Player)
        assertEquals(41_000L, l.local.starts.first().q.positionMs); assertNull(l.local.starts.first().moved)
        assertTrue(l.net.posts.first().claim)
    }

    @Test fun nothingMovesWhenThereIsNothingToMoveOrNoRemote() = run {
        val l = Lane(this); l.asPlayer(); l.link.takeHere()
        assertTrue(l.net.presses.isEmpty() && l.said.isEmpty())
    }

    // ---- 038: the same events in the orders a real network gives them

    private val mine = listOf(ref(7), ref(8))

    @Test fun aStateOfTheOldPlayerThatCrossesTheClaimDoesNotStopWhatWasJustStarted() = run {
        val l = Lane(this); l.asRemote(queue = three)
        val gate = CompletableDeferred<Unit>(); l.net.hold = gate
        l.local.userStart(mine, "Car"); l.quiet()                                                  // picked in the car: this device's own (AC-12)
        assertTrue(l.net.posts.last().claim && l.role() == Role.Player)
        l.advance(1_000)
        l.state(Lane.st("Pixel 9", sounding = true))                                               // sent before the claim was read
        assertTrue(l.local.wantsToPlay && l.role() == Role.Player && l.said.isEmpty())
        gate.complete(Unit); l.net.hold = null; l.quiet(); l.advance(1_000)
        l.state(Lane.st("Pixel 9", sounding = true), late = 3_000)                                 // and one held up on the way until after the answer
        assertTrue(l.local.wantsToPlay && l.role() == Role.Player && l.said.isEmpty())
        l.state(Lane.st("Pixel 9", sounding = true))                                               // a later one is the truth (AC-2)
        assertTrue(!l.local.wantsToPlay && l.role() == Role.Remote("Pixel 9"))
    }

    @Test fun aClaimThatDidNotGetThroughIsTriedAgainForTenSecondsAndThenNoLongerAClaim() = run {
        val l = Lane(this); l.connect(); l.state(gone())
        l.net.reply = RemoteReply.Failed
        l.local.userStart(mine, "S"); l.quiet()
        val n = l.net.posts.size
        l.advance(2_100)
        assertTrue(l.net.posts.size == n + 1 && l.net.posts.all { it.claim })
        repeat(5) { l.advance(2_100) }
        l.net.reply = RemoteReply.Conflict("Mac")                                                  // hours on, another device has started since: it is the later one (AC-2)
        l.state(Lane.st("Mac", queue = three, v = 4))
        assertTrue(!l.local.wantsToPlay && l.role() == Role.Remote("Mac")); assertEquals(listOf("Paused · now playing on Mac"), l.said)
    }

    @Test fun aStartWhileTheServerIsAwayIsDrawnAsThisDevicesOwnAtOnce() = run {
        val l = Lane(this); l.asRemote(queue = three)
        l.net.close(); l.quiet(); l.advance(15_100)
        assertEquals(Role.Quiet("Pixel 9", Why.Answering), l.role())
        l.net.reply = RemoteReply.Failed
        l.local.userStart(mine, "S"); l.quiet()
        assertTrue(l.role() == Role.Player && l.link.remote.queue.isEmpty() && l.local.wantsToPlay && l.link.strip(true) == null)
    }

    @Test fun whileItIsQuietOnlyPlayDoesAnythingAndItCarriesOnHere() = run {
        val l = Lane(this); l.asRemote(queue = three, index = 1)
        l.state(Lane.st("Pixel 9", index = 1, positionMs = 41_000, quiet = true))
        val p = l.link.remote
        assertTrue(l.role() == Role.Quiet("Pixel 9", Why.Answering) && !p.playing && !p.wantsToPlay && !p.starting)        // the control shows Play, not Pause
        p.next(); p.previous(); p.albumStep(1); p.retry(); p.seek(3_000); p.remove(0); p.move(0, 1); p.clear(); p.jump(2); l.quiet()
        assertTrue(l.net.presses.isEmpty() && l.said.isEmpty())
        p.toggle(); l.quiet()
        assertTrue(ids(l.local.queue) == listOf<Long>(1, 2, 3) && l.local.index == 1 && l.local.wantsToPlay && l.role() == Role.Player)
    }

    @Test fun theSourceLineComesWithTheQueueAndMovesWithIt() = run {
        val l = Lane(this); l.connect()
        l.state(Lane.st("Pixel 9", queue = three, index = 1).copy(source = "Playing from Dub techno")); l.state(Lane.st("Pixel 9", index = 1))
        assertTrue(l.link.remote.source == "Playing from Dub techno" && l.link.remote.line == "Playing from Dub techno · on Pixel 9")
        val move = async { l.link.takeHere() }; l.quiet()
        l.state(Lane.st("Pixel 9", index = 1, sounding = false, did = l.net.pressIds.last())); move.await(); l.quiet()
        assertTrue(l.local.source == "Playing from Dub techno" && l.net.posts.first().source == "Playing from Dub techno" && l.link.remote.line.isEmpty())
    }

    @Test fun anAlbumPressedFromARemoteKeepsThePlayersOwnSourceLine() = run {
        val l = Lane(this); l.asPlayer(); l.local.userStart(three, "Playing from your feed"); l.quiet()
        l.press("a", RemoteDo.Album(mine, "whatever the remote shows"))
        assertTrue(l.local.source == "Playing from your feed" && l.said.last() == "Playing from Mac")
    }

    @Test fun playOnTheLockScreenPlaysMusicThatWasPausedElsewhere() = run {
        val l = Lane(this); l.asRemote(queue = three, index = 1, sounding = false)
        assertTrue(l.link.playByOther()); l.quiet()
        l.state(Lane.st("Pixel 9", index = 1, sounding = false, did = l.net.pressIds.last())); l.quiet()
        assertTrue(l.local.wantsToPlay && l.role() == Role.Player)
    }

    @Test fun onlyThePersonsOwnStartClaimsNotAudioFocusOrAHeadsetOrATrackEnding() {
        val p = androidx.media3.common.Player::class.java
        assertTrue(startsByPerson(true, p.getField("PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST").getInt(null)))
        for (r in listOf("AUDIO_FOCUS_LOSS", "AUDIO_BECOMING_NOISY", "REMOTE", "END_OF_MEDIA_ITEM", "SUPPRESSED_TOO_LONG")) assertFalse(r, startsByPerson(true, p.getField("PLAY_WHEN_READY_CHANGE_REASON_$r").getInt(null)))
        assertFalse(startsByPerson(false, 1))
    }

    @Test fun playWithNothingQueuedClaimsNothing() = run {
        val l = Lane(this); l.connect(); l.state(gone())
        l.local.wantsToPlay = true; l.link.started(); l.quiet()
        assertTrue(l.net.posts.isEmpty() && l.role() == Role.None)
    }

    @Test fun anAnswerFromBeforeTheLossDoesNotTakeTheRoleBack() = run {
        val l = Lane(this); l.asPlayer(); l.local.userStart(three, "S"); l.local.sound(); l.quiet()
        val gate = CompletableDeferred<Unit>(); l.net.hold = gate
        l.local.seek(9_000); l.quiet(); l.advance(1_000)
        l.send(Body.Lost("Mac")); gate.complete(Unit); l.net.hold = null; l.quiet()
        assertEquals(Role.Remote("Mac"), l.role())
    }

    @Test fun aRefusedPostKeepsTheQueueThatTheStreamAlreadyBrought() = run {
        val l = Lane(this); l.connect(); l.state(gone())
        l.local.userStart(three, "S"); l.local.sound(); l.quiet()
        val gate = CompletableDeferred<Unit>(); l.net.hold = gate; l.net.reply = RemoteReply.Conflict("Mac")
        l.local.seek(9_000); l.quiet(); l.advance(1_000)
        l.state(Lane.st("Mac", queue = mine)); gate.complete(Unit); l.net.hold = null; l.quiet()
        assertTrue(l.role() == Role.Remote("Mac") && ids(l.link.remote.queue) == listOf<Long>(7, 8))
    }

    @Test fun aStartWithNoConnectionYetClaimsAsSoonAsThereIsOne() = run {
        val l = Lane(this)
        l.local.userStart(mine, "Car"); l.quiet()                                                  // in the car with the app behind: nothing is connected (AC-12)
        assertTrue(l.role() == Role.Player && l.net.posts.isEmpty())                               // which is what the app connects on
        l.link.connect(l.net); l.quiet()
        l.state(Lane.st("Mac", queue = three, sounding = false))
        assertTrue(l.net.posts.first().claim && l.local.wantsToPlay && l.role() == Role.Player && l.said.isEmpty())
    }

    @Test fun aStartThatStoppedBeforeTheConnectionIsNoClaim() = run {
        val l = Lane(this)
        l.local.userStart(mine, "Car"); l.local.pause(); l.quiet()
        l.link.connect(l.net); l.quiet()
        assertEquals(Role.None, l.role())
    }

    @Test fun aPressStuckBehindAnotherIsNotSentOnceItWasGivenUpOn() = run {
        val l = Lane(this); l.asRemote(queue = three)
        val gate = CompletableDeferred<Unit>(); l.net.pressHold = gate
        l.link.remote.pause(); l.quiet(); l.link.remote.next(); l.quiet()
        l.advance(5_100)
        assertEquals(2, l.said.size)
        gate.complete(Unit); l.net.pressHold = null; l.quiet()
        assertEquals(listOf<RemoteDo>(RemoteDo.Pause), l.net.presses.toList())
    }

    @Test fun aDeviceOpenedWhileThePlayerIsSilentIsOfferedNothingAndBecomesItsRemoteWhenItAnswers() = run {
        val l = Lane(this); l.connect()
        l.state(Lane.st("Pixel 9", queue = three, quiet = true))
        assertTrue(l.role() == Role.None && l.link.strip(false) == null)
        l.state(Lane.st("Pixel 9", index = 1))                                                      // the queue came once, with the first
        assertTrue(l.role() == Role.Remote("Pixel 9") && l.link.remote.current?.trackId == 2L)
    }

    @Test fun aPausedPlayerKeepsItsPlaceThroughADeploy() = run {
        val l = Lane(this); l.asPlayer(); l.local.userStart(three, "S"); l.local.pause(); l.quiet()
        val n = l.net.posts.size
        l.state(RemoteState(player = null, fresh = true))
        val p = l.net.posts.last()
        assertTrue(l.net.posts.size == n + 1 && p.claim && !p.sounding && p.queue?.size == 3 && l.role() == Role.Player)
    }

    @Test fun aStreamThatKeepsEndingAtOnceIsOpenedLessAndLess() = run {
        val l = Lane(this); l.connect(); l.send(Body.Beat)
        for (wait in listOf(1_000L, 2_000, 4_000)) {
            val n = l.net.opens
            l.net.close(); l.quiet(); l.advance(wait - 200)
            assertEquals(n, l.net.opens)
            l.advance(300); assertEquals(n + 1, l.net.opens)
            l.send(Body.Beat)
        }
    }

    // ---- 038 B4: this device as a remote

    private fun st(sounding: Boolean = true, index: Int = 0, did: String? = null) = Lane.st("Pixel 9", index = index, sounding = sounding, did = did)

    @Test fun theScreensPressTheOtherAndAStartGoesToItExceptWhileItIsQuiet() = run {
        val l = Lane(this); val own: PlayerControls = l.local
        assertTrue(l.link.shown(own) === own && l.link.out(own) === own)
        l.asRemote(queue = three)
        assertTrue(l.link.shown(own) === l.link.remote && l.link.out(own) === l.link.remote)
        l.link.out(own)!!.play(mine, "S"); l.quiet()
        assertTrue(l.net.presses.single() is RemoteDo.Start && l.local.queue.isEmpty() && l.local.calls.none { it.startsWith("play") || it == "start" })
        l.state(Lane.st("Pixel 9", quiet = true))
        assertTrue(l.link.shown(own) === l.link.remote && l.link.out(own) === own)
    }

    @Test fun aStartIsOnePressAndNothingIsResolvedOrLoadedHere() = run {
        val l = Lane(this); l.asRemote()
        val out: PlayerControls = l.link.remote
        out.play(listOf(ref(7), ref(8)), "Playing from X", 1); l.quiet()
        assertEquals(listOf<RemoteDo>(RemoteDo.Start(SavedQueue("Playing from X", listOf(ref(7), ref(8)), 1, 0))), l.net.presses.toList())
        assertTrue(l.local.queue.isEmpty() && l.local.calls.none { it == "start" || it == "play" })
    }

    @Test fun everyControlIsOnePressNamingTheQueueItWasMadeOn() = run {
        val l = Lane(this); l.asRemote(queue = three, index = 1)
        val out: PlayerControls = l.link.remote
        out.toggle(); out.next(); out.previous(); out.albumStep(-1); out.retry(); out.seek(12_500)
        out.jump(2); out.remove(0); out.move(0, 2); out.clear()
        out.insertAlbum(listOf(ref(9)), "Playing X"); out.add(listOf(ref(10))); out.append(listOf(ref(11))); l.quiet()
        assertEquals(listOf(RemoteDo.Pause, RemoteDo.Next, RemoteDo.Previous, RemoteDo.AlbumStep(-1), RemoteDo.Retry, RemoteDo.Seek(12_500), RemoteDo.Jump(1, 2), RemoteDo.Remove(1, 0), RemoteDo.Move(1, 0, 2), RemoteDo.Clear(1),
            RemoteDo.Album(listOf(ref(9)), "Playing X"), RemoteDo.Add(listOf(ref(10)), true), RemoteDo.Add(listOf(ref(11)), false)), l.net.presses.toList())
        l.state(st(sounding = false, index = 1)); l.link.remote.toggle(); l.quiet()
        assertEquals(RemoteDo.Play, l.net.presses.last())
    }

    @Test fun theStateIsDrawnAndThePlaceMovesOnByItselfWhileItSounds() = run {
        val l = Lane(this); l.asRemote(queue = three, index = 1)
        val p = l.link.remote
        assertTrue(ids(p.queue) == listOf<Long>(1, 2, 3) && p.current?.trackId == 2L && p.playing && p.wantsToPlay && !p.starting && p.line == "Playing on Pixel 9")
        assertTrue(p.positionMs == 41_000L && p.durationMs == 200_000L)
        l.advance(2_000); assertEquals(43_000L, p.positionMs)
        l.state(Lane.st("Pixel 9", positionMs = 50_000, sounding = false, ageMs = 4_000))
        l.advance(5_000); assertTrue(p.positionMs == 50_000L && !p.playing)                           // a paused place stands still
        l.state(Lane.st("Pixel 9", positionMs = 50_000, sounding = true, ageMs = 4_000))
        assertEquals(54_000L, p.positionMs)
    }

    @Test fun aPressShowsItsRingUntilTheAnswerAndSaysSoWhenItWasNotTakenInFiveSeconds() = run {
        val l = Lane(this); l.asRemote(sounding = false)
        val p = l.link.remote
        p.toggle(); l.quiet()
        assertTrue(p.starting && l.net.presses.size == 1)
        l.state(st(did = l.net.pressIds.first()))
        assertTrue(!p.starting && l.said.isEmpty())
        p.next(); l.quiet()
        l.advance(4_900); assertTrue(l.said.isEmpty())
        l.advance(200)
        assertEquals(listOf("Pixel 9 didn't take that. Nothing changed."), l.said); assertTrue(!p.starting && l.net.presses.size == 2)
        l.net.pressReply = RemoteReply.Conflict(null)
        p.pause(); l.quiet()
        assertEquals(2, l.said.size)
    }

    @Test fun aRefusedChangeSaysTheQueueChanged() = run {
        val l = Lane(this); l.asRemote()
        l.link.remote.remove(1); l.quiet()
        l.state(st(did = l.net.pressIds.first()).copy(no = true))
        assertEquals(listOf("The queue changed on Pixel 9. Try again."), l.said)
    }

    @Test fun theDevicesOwnQueueIsNeverOverwrittenByWhatItShowsAsARemote() = run {
        val l = Lane(this)
        l.local.userStart(listOf(ref(40)), "mine"); l.local.pause()
        l.asRemote()
        assertTrue(ids(l.local.queue) == listOf<Long>(40) && l.local.source == "mine" && l.link.remote.queue.size == 3)
    }

    @Test fun aRemoteThatFindsItselfSoundingPausesAndSaysWhy() = run {
        val l = Lane(this)
        l.local.userStart(three, "S"); l.local.sound(); l.advance(11_000); l.connect()            // its start is the older one (AC-2)
        l.state(Lane.st("Mac", queue = three))
        assertTrue(!l.local.wantsToPlay && l.said == listOf("Paused · now playing on Mac") && l.role() == Role.Remote("Mac"))
    }

    @Test fun untilTheFirstAnswerItIsNotSettledAndTwoSecondsEndTheWait() = run {
        val l = Lane(this); l.link.connect(l.net); l.quiet()
        assertFalse(l.link.settled.value)
        l.advance(2_100); assertTrue(l.link.settled.value)
        val k = Lane(this); k.link.connect(k.net); k.quiet()
        k.state(gone())
        assertTrue(k.link.settled.value && k.role() == Role.None)
    }

    @Test fun theRoleFollowsWhatTheServerSaysAndTheOfferIsOnlyForADeviceThatWasARemote() = run {
        val l = Lane(this); l.asRemote()
        l.state(Lane.st("Pixel 9", quiet = true)); assertEquals(Role.Quiet("Pixel 9", Why.Answering), l.role())
        l.state(Lane.st("Pixel 9")); assertEquals(Role.Remote("Pixel 9"), l.role())
        val over = RemoteState(player = null, was = "Pixel 9")
        l.state(over); assertEquals(Role.Quiet("Pixel 9", Why.Over), l.role())
        val k = Lane(this); k.connect(); k.state(over)                                              // never a remote: opened after the music ended (AC-18)
        assertEquals(Role.None, k.role())
    }

    @Test fun aDeployKeepsWhatIsShownForFifteenSecondsThenTheRoleIsOver() = run {
        val l = Lane(this); l.asRemote()
        val fresh = RemoteState(player = null, fresh = true)
        l.state(fresh)
        l.advance(14_500); assertEquals(Role.Remote("Pixel 9"), l.role())
        l.advance(1_000); assertEquals(Role.Quiet("Pixel 9", Why.Over), l.role())
        val k = Lane(this); k.asRemote(); k.state(fresh); k.state(Lane.st("Pixel 9"))
        k.advance(20_000); assertEquals(Role.Remote("Pixel 9"), k.role())
    }

    @Test fun aRemoteWhoseOwnConnectionIsGoneFifteenSecondsSaysTheOtherIsNotAnswering() = run {
        val l = Lane(this); l.asRemote()
        l.net.close(); l.quiet()
        l.advance(14_000); assertEquals(Role.Remote("Pixel 9"), l.role())
        l.advance(2_000); assertEquals(Role.Quiet("Pixel 9", Why.Answering), l.role())
        l.state(Lane.st("Pixel 9")); assertEquals(Role.Remote("Pixel 9"), l.role())
    }

    @Test fun theConnectionComesBackAfterOneTwoFourSecondsUpToThirty() = run {
        val l = Lane(this); l.connect()
        listOf(1_000L, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000).forEachIndexed { n, wait ->
            l.net.close(); l.quiet(); assertEquals(n + 1, l.net.opens)
            l.advance(wait - 100); assertEquals(n + 1, l.net.opens)
            l.advance(200); assertEquals(n + 2, l.net.opens)
        }
    }

    @Test fun aPostThatIsAnsweredOpensALostConnectionAtOnceAndNotOneThatWasOpenedAndEnded() = run {
        val l = Lane(this); l.connect(); l.local.userStart(listOf(ref(1)), "x"); l.quiet()
        l.net.reply = RemoteReply.Failed
        for (w in listOf(1_000L, 2_000, 4_000)) { l.net.close(); l.quiet(); l.advance(w) }
        l.net.close(); l.quiet(); val n = l.net.opens
        l.local.seek(5_000); l.quiet(); assertEquals(n, l.net.opens)
        l.net.reply = null
        l.local.seek(6_000); l.quiet(); assertEquals(n + 1, l.net.opens)
        // Two devices with one id end each other's connection: each post must not open it again.
        l.state(RemoteState(player = "Android", you = true)); l.net.close(); l.quiet()
        l.local.seek(7_000); l.quiet(); assertEquals(n + 1, l.net.opens)
    }

    @Test fun whatIsSpokenOfARoleIsNeverOnlyAGuessAtPlayingOrPaused() = run {
        val l = Lane(this); assertNull(l.link.spoken); l.asRemote()
        assertEquals("Now controlling Pixel 9", l.link.spoken)
        l.state(Lane.st("Pixel 9", quiet = true)); assertEquals("Pixel 9 isn't answering", l.link.spoken)
    }

    @Test fun theStripSaysWhatIsHappeningAndNothingWithNoPlayerElsewhere() = run {
        val l = Lane(this); l.asRemote()
        assertEquals(RemoteLink.Words("Playing on Pixel 9", "Pixel 9", "Switch here"), l.link.strip(true))
        assertEquals(RemoteLink.Words("Paused on Pixel 9", "Pixel 9", "Switch here"), l.link.strip(false))
        l.state(Lane.st("Pixel 9", quiet = true))
        assertEquals(RemoteLink.Words("Pixel 9 isn't answering", "Pixel 9", "Carry on here", quiet = true), l.link.strip(true))
        l.state(RemoteState(player = null, was = "Pixel 9"))
        assertEquals(RemoteLink.Words("Was playing on Pixel 9", "Pixel 9", "Carry on here", quiet = true), l.link.strip(false))
        val k = Lane(this); k.asPlayer()
        assertTrue(k.link.strip(true) == null && Lane(this).link.strip(true) == null)
    }

    // ---- The service's own ways in (the lead's review) ----

    @Test fun aPauseFromTheCarStartsNothingOnARemoteAndAPlayFromItIsSwitchHere() = run {
        val f = FakePlayer(); var asked = 0; var elsewhere = true
        val p = SessionPlayer(f.player) { asked++; elsewhere }
        p.pause(); p.playWhenReady = false
        assertEquals(0, asked); assertEquals("pause", f.calls.first())
        p.play(); p.playWhenReady = true
        assertEquals(2, asked); assertTrue("play" !in f.calls)
        elsewhere = false; p.play()
        assertEquals("play", f.calls.last())
    }

    @Test fun aListPickedInTheCarOnARemoteWithNoQueueOfItsOwnPlaysThatListAndNotTheOthers() = run {
        val l = Lane(this); l.asRemote()
        l.link.startedElsewhere()                                                                    // the car's list is about to be set: this phone's queue is still empty
        assertEquals(Role.Player, l.role()); assertTrue(!l.link.playByOther())
        l.local.sound(false); l.quiet()
        assertTrue(l.net.posts.none { it.end })
        l.local.userStart(listOf(ref(70)), "Car"); l.quiet()
        val p = l.net.posts.last(); assertTrue(p.claim); assertEquals(listOf(70L), p.queue?.map { it.trackId })
    }

    @Test fun aWaitForTheNetworkEndsInNothingOnceTheMusicIsElsewhereAndClaimsNothingElse() = run {
        val l = Lane(this); l.asRemote()
        l.link.again { l.local.play() }
        assertTrue("play" !in l.local.calls); assertEquals(Role.Remote("Pixel 9"), l.role())
        val k = Lane(this); k.local.restore(listOf(ref(1)))
        k.link.again { k.local.play(); k.link.started() }                                            // as the service's listener tells it, inside the call
        assertTrue("play" in k.local.calls); assertEquals(Role.None, k.role())
    }

    @Test fun aQueueThatChangedWhileAPostWasOnItsWayGoesWithTheNext() = run {
        val l = Lane(this); l.asPlayer()
        val gate = CompletableDeferred<Unit>(); l.net.hold = gate
        l.local.userStart(listOf(ref(1), ref(2), ref(3)), "x"); l.quiet()                            // its queue is on its way
        val v = l.net.posts.last().v
        l.press("a", RemoteDo.Remove(v, 2)); l.press("b", RemoteDo.Remove(v, 1))                     // the second names the old queue, and is refused
        l.net.hold = null; gate.complete(Unit); l.quiet()
        assertEquals(listOf(1L, 2L), l.net.posts.mapNotNull { it.queue }.last().map { it.trackId })
        assertEquals(l.net.posts.last().v, l.net.posts.last { it.queue != null }.v)
    }
}
