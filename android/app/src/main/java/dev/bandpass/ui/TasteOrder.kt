package dev.bandpass.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import dev.bandpass.feed.Taste
import dev.bandpass.feed.TasteNote
import dev.bandpass.feed.TasteScores
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Spec 026: Your taste on one list: the line to draw, the scores to sort by, the press, and what any other order's press does. */
internal class TasteUi(val note: TasteNote, val scores: Map<String, Int>, val choose: () -> Unit, val clear: () -> Unit)

/**
 * Your taste on one list. [owner]: which list it is, where one screen shows several (My collection's tabs). [keys]: what the
 * list is asked by ([Taste.key]). [chosen]: the list is in that order. [fan]: who is connected, or null. A press asks for the
 * scores first and takes the order ([apply]) only when some landed: the mark stays on the order the list is in while they are
 * asked for, and a press that cannot be answered changes nothing and says why (AC-4, the States).
 */
@Composable
internal fun rememberTaste(holder: TasteScores, fan: Long?, owner: Any, keys: List<String>, chosen: Boolean, apply: () -> Unit): TasteUi {
    val scores by holder.scores.collectAsState()
    var note by remember(owner) { mutableStateOf(TasteNote()) }
    var job by remember(owner) { mutableStateOf<Job?>(null) }
    // A press still asking when its list leaves is dropped: its answer would otherwise order the list that took its place.
    DisposableEffect(owner) { onDispose { job?.cancel() } }
    val local = rememberCoroutineScope()
    val take by rememberUpdatedState(apply)
    suspend fun load(): TasteNote { note = TasteNote(Taste.ASKING, asking = true); return holder.load(fan, keys).also { note = it } }
    // A list already in this order asks for what it has gained (AC-11); what is held costs nothing.
    LaunchedEffect(chosen, keys, fan) { if (chosen && keys.isNotEmpty()) load() }
    return TasteUi(note, scores, choose = { job?.cancel(); job = local.launch { if (load().scored > 0) take() } }, clear = { job?.cancel(); note = TasteNote() })
}
