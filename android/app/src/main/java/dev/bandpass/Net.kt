package dev.bandpass

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * Whether the phone has a working connection (the subway, 2026-12-13): it tells "no connection" from "too slow", and the
 * player waiting on one resumes when it is back.
 */
object Net {
    val online = MutableStateFlow(true)
    private var watching = false

    /** A server's line while the phone has no connection: the connection is the cause, not the server (the audit, 2026-12-14). */
    fun away(line: String): String = if (online.value) line else "No connection"

    @Synchronized fun watch(context: Context) {
        if (watching) return
        watching = true
        val cm = context.applicationContext.getSystemService(ConnectivityManager::class.java)
        online.value = cm.getNetworkCapabilities(cm.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(n: Network, c: NetworkCapabilities) { online.value = c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) }
            override fun onLost(n: Network) { online.value = false }
        })
    }
}
