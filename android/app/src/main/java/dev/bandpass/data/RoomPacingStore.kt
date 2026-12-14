package dev.bandpass.data

import dev.bandpass.bandcamp.PacingState
import dev.bandpass.bandcamp.PacingStore

class RoomPacingStore(private val dao: PacingDao) : PacingStore {
    override suspend fun load() = dao.get()?.let { PacingState(it.hourKey, it.hourCount, it.dayKey, it.dayCount, it.pausedUntil, it.limited) } ?: PacingState()
    override suspend fun save(state: PacingState) = dao.put(PacingRow(0, state.hourKey, state.hourCount, state.dayKey, state.dayCount, state.pausedUntil, state.limited))
}
