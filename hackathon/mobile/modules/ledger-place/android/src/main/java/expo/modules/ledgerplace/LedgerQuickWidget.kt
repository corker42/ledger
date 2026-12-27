package expo.modules.ledgerplace

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/** Display no private data. The app still goes through the standard lock screen. */
class LedgerQuickWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
      launch.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      launch.putExtra(QUICK, true)
      val remote = RemoteViews(context.packageName, R.layout.ledger_widget)
      remote.setOnClickPendingIntent(R.id.quick_add, PendingIntent.getActivity(
        context, id, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
      manager.updateAppWidget(id, remote)
    }
  }
  companion object { const val QUICK = "ledger.open.add" }
}
