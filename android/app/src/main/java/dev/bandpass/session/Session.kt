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
}
