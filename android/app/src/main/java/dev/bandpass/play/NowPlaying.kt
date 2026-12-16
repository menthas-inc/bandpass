package dev.bandpass.play

import android.content.Context
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.SessionCommand
import dev.bandpass.R

/**
 * The now-playing actions of our own (AC-30, AC-31): the heart, then the top three playlists, numbered so they stay
 * apart where a car shows icons only. The phone's media controls show the first two custom actions beside previous and
 * next, which is the heart and playlist 1 (frame 17); the car shows as many as fit, dropping from the end (frames 14, 15).
 */
@OptIn(UnstableApi::class)
object NowPlaying {
    data class Slot(val id: String, val name: String, val holds: Boolean)
    const val PLAYLIST = "dev.bandpass.PLAYLIST_"
    private val SLOT_ICONS = listOf(R.drawable.ic_playlist_slot_1, R.drawable.ic_playlist_slot_2, R.drawable.ic_playlist_slot_3)

    fun commands() = listOf(SessionCommand(PlaybackService.HEART, Bundle.EMPTY)) + SLOT_ICONS.indices.map { SessionCommand(PLAYLIST + it, Bundle.EMPTY) }

    /** The slot a custom action names, or null. */
    fun slotOf(action: String) = action.removePrefix(PLAYLIST).takeIf { action.startsWith(PLAYLIST) }?.toIntOrNull()?.takeIf { it in SLOT_ICONS.indices }

    fun buttons(context: Context, heartOn: Boolean, slots: List<Slot>): List<CommandButton> =
        listOf(heart(context, heartOn)) + slots.take(SLOT_ICONS.size).mapIndexed { i, s ->
            CommandButton.Builder(CommandButton.ICON_UNDEFINED)
                .setCustomIconResId(if (s.holds) R.drawable.ic_check else SLOT_ICONS[i])
                .setDisplayName(if (s.holds) "In ${s.name}" else "Add to ${s.name}")
                .setSessionCommand(SessionCommand(PLAYLIST + i, Bundle.EMPTY))
                .setSlots(CommandButton.SLOT_OVERFLOW)
                .build()
        }

    /** Spec 037 AC-3: a guest's track has no heart and no playlists on the notification, the lock screen or in the car. */
    fun buttonsFor(context: Context, ref: TrackRef?, signedIn: Boolean, heartOn: Boolean, slots: List<Slot>): List<CommandButton> =
        if (ref != null && !PlayRules.records(ref, signedIn)) emptyList() else buttons(context, heartOn, slots)

    private fun heart(context: Context, on: Boolean) = CommandButton.Builder(if (on) CommandButton.ICON_HEART_FILLED else CommandButton.ICON_HEART_UNFILLED)
        .setDisplayName(context.getString(if (on) R.string.heart_remove else R.string.heart_add))
        .setSessionCommand(SessionCommand(PlaybackService.HEART, Bundle.EMPTY))
        .setSlots(CommandButton.SLOT_OVERFLOW)
        .build()
}
