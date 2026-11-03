package dev.bandpass.session

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Whether the Bandcamp session in the engine is good (feature spec item 2, AC-3). Never holds the session itself. */
object Session {
    sealed interface State {
        data object Unknown : State
        data class In(val fanId: Long) : State
        data object Lapsed : State
    }

    private val state = MutableStateFlow<State>(State.Unknown)
    val current: StateFlow<State> = state

    fun loggedIn(fanId: Long) { state.value = State.In(fanId) }
    fun lapsed() { state.value = State.Lapsed }
    /** For tests: back to not knowing. */
    internal fun forget() { state.value = State.Unknown }
}

/** Who the person is, for the calls that need their fan id. */
object Who {
    /** Known after a refresh; otherwise one summary call, so a list opened before any refresh still reads (the person, 2026-11-03). */
    suspend fun fanId(call: dev.bandpass.bandcamp.Call): Long? {
        when (val s = Session.current.value) {
            is Session.State.In -> return s.fanId
            Session.State.Lapsed -> return null
            Session.State.Unknown -> Unit
        }
        return when (val me = dev.bandpass.bandcamp.Summary.fetch(call)) {
            is dev.bandpass.bandcamp.Got.Ok -> me.value.fanId.also(Session::loggedIn)
            is dev.bandpass.bandcamp.Got.Fail -> { if (me.failure == dev.bandpass.bandcamp.Failure.LoggedOut) Session.lapsed(); null }
        }
    }
}
