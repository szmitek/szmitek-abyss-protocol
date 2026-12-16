package app.abyssprotocol.vault

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.view.WindowManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.DataInputStream
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

// Only the latest delivery may be consumed. Keep neither a file nor a persisted URI grant.
private object Inbox {
  val worker = Executors.newSingleThreadExecutor()
  val latest = AtomicReference<VaultReceiveActivity?>()
  val pending = AtomicReference<String?>()
}

class VaultInboxModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AbyssVaultInbox")
    Function("take") { Inbox.pending.getAndSet(null) }
  }
}

private const val MAX_BACKUP_BYTES = 24 * 1024 * 1024
private const val SOURCE = "app.abyssprotocol.mobile.SharingFileProvider"
private val exportPath = Regex("/cached_expo_files/data-vault/Abyss-Protocol-[0-9]{13}\\.json")

class VaultReceiveActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    if (savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
      finish()
      return
    }
    Inbox.latest.set(this)
    Inbox.pending.set(null)
    Inbox.worker.execute {
      if (Inbox.latest.get() !== this) return@execute
      // The empty string is an explicit rejection. Never log sender-controlled details.
      val result = try { readExport(intent) } catch (_: Exception) { "" }
      runOnUiThread {
        if (Inbox.latest.compareAndSet(this, null) && !isFinishing && !isDestroyed) {
          Inbox.pending.set(result)
          // Start only our own main activity, without forwarding the share or its grants.
          startActivity(Intent().setClassName(packageName, "$packageName.MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
        }
        finish()
      }
    }
  }

  override fun onDestroy() {
    Inbox.latest.compareAndSet(this, null)
    super.onDestroy()
  }

  @Suppress("DEPRECATION")
  private fun readExport(request: Intent): String {
    require(request.action == Intent.ACTION_SEND && request.type == "application/json")
    require(request.data == null && request.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
    require(!request.hasExtra(Intent.EXTRA_TEXT) && !request.hasExtra(Intent.EXTRA_HTML_TEXT))
    val uri = requireNotNull(if (Build.VERSION.SDK_INT >= 33) {
      request.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      request.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
    })
    request.clipData?.let {
      require(it.itemCount == 1 && it.getItemAt(0).uri == uri && it.getItemAt(0).intent == null)
    }
    require(uri.scheme == "content" && uri.encodedAuthority == SOURCE)
    require(uri.encodedQuery == null && uri.encodedFragment == null && exportPath.matches(uri.encodedPath ?: ""))
    require(SOURCE != "$packageName.SharingFileProvider")
    // FileProvider exports regular files. Reject pipes and unknown sizes before allocating.
    val descriptor = requireNotNull(contentResolver.openFileDescriptor(uri, "r"))
    DataInputStream(ParcelFileDescriptor.AutoCloseInputStream(descriptor)).use { input ->
      val size = descriptor.statSize
      require(size in 1L..MAX_BACKUP_BYTES.toLong())
      val bytes = ByteArray(size.toInt())
      input.readFully(bytes)
      require(input.read() == -1)
      return Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString()
    }
  }
}
