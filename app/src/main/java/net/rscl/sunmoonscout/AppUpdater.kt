package net.rscl.sunmoonscout

/**
 * Finds and installs new versions. The github and play builds each have their own createUpdater.
 *
 * Answers are JSON with a "state": none, available (with "version"), progress (with "percent"),
 * confirm, permission or error (with "message"). Every answer also has "current", the installed version.
 */
interface AppUpdater {
    fun check(answer: (String) -> Unit)
    fun install(answer: (String) -> Unit)
}
