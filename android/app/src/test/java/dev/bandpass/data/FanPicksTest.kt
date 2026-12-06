package dev.bandpass.data

import dev.bandpass.sync.FanPick
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

/** Spec 030 AC-5: the night's fans to follow are kept on the phone with the list, so they are there offline and after a restart. */
class FanPicksTest {
    private val dir = Files.createTempDirectory("fans").toFile()
    private val file = File(dir, "fans.json")
    private val two = listOf(FanPick(10, "ann-1", "Ann B", 12, 30, 3920, 1248), FanPick(14, "cy", "cy", 0, 0))

    @Test fun keptAcrossARestartAndAnEmptyListForgetsThem() = runTest {
        assertEquals(emptyList<FanPick>(), FanPicks(file).list.value)
        FanPicks(file).replace(two)
        assertEquals(two, FanPicks(file).list.value)
        val p = FanPicks(file); p.replace(emptyList()); assertEquals(emptyList<FanPick>(), p.list.value); assertEquals(emptyList<FanPick>(), FanPicks(file).list.value)
    }

    @Test fun aFileOfAnotherShapeIsNone() {
        file.writeText("{not json"); assertEquals(emptyList<FanPick>(), FanPicks(file).list.value)
        file.writeText("""[{"fanId":"x"}]"""); assertEquals(emptyList<FanPick>(), FanPicks(file).list.value)
    }
}
