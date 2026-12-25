package com.albaraa.contracting;

import android.content.Context;
import android.graphics.Color;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name = "HtmlPrint")
public class HtmlPrintPlugin extends Plugin {
    // Keep dedicated WebViews alive for the lifetime of their Android print jobs.
    private final List<WebView> activePrintViews =
        Collections.synchronizedList(new ArrayList<WebView>());

    @PluginMethod
    public void printHtml(PluginCall call) {
        final String html = call.getString("html");
        final String paperSize = call.getString("paperSize", "A4");
        final String requestedName = call.getString("jobName", "تقرير مكتب البراء");
        if (html == null || html.trim().isEmpty()) {
            call.reject("محتوى التقرير فارغ.");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                final WebView printView = new WebView(getContext());
                activePrintViews.add(printView);
                printView.setBackgroundColor(Color.WHITE);
                printView.getSettings().setJavaScriptEnabled(false);
                printView.getSettings().setDomStorageEnabled(false);
                printView.getSettings().setAllowFileAccess(true);
                printView.getSettings().setAllowContentAccess(false);
                printView.setWebViewClient(new WebViewClient() {
                    private boolean submitted = false;

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (submitted) return;
                        submitted = true;
                        try {
                            PrintManager manager = (PrintManager)
                                getContext().getSystemService(Context.PRINT_SERVICE);
                            if (manager == null) {
                                call.reject("خدمة الطباعة غير متاحة على هذا الجهاز.");
                                return;
                            }
                            String jobName = requestedName.trim().isEmpty()
                                ? "تقرير مكتب البراء" : requestedName;
                            PrintAttributes.MediaSize media = "A5".equalsIgnoreCase(paperSize)
                                ? PrintAttributes.MediaSize.ISO_A5
                                : PrintAttributes.MediaSize.ISO_A4;
                            PrintAttributes attributes = new PrintAttributes.Builder()
                                .setMediaSize(media)
                                .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                                .build();
                            manager.print(jobName, printView.createPrintDocumentAdapter(jobName), attributes);
                            JSObject result = new JSObject();
                            result.put("started", true);
                            result.put("paperSize", "A5".equalsIgnoreCase(paperSize) ? "A5" : "A4");
                            call.resolve(result);
                        } catch (Exception error) {
                            call.reject("تعذر بدء طباعة التقرير: " + error.getMessage(), error);
                        }
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request,
                                                android.webkit.WebResourceError error) {
                        if (request != null && request.isForMainFrame()) {
                            call.reject("تعذر تحميل صفحة التقرير للطباعة.");
                        }
                    }
                });
                // Capacitor copies www into android_asset/public; this base URL resolves local Cairo fonts.
                printView.loadDataWithBaseURL(
                    "file:///android_asset/public/",
                    html,
                    "text/html",
                    "UTF-8",
                    null
                );
            } catch (Exception error) {
                call.reject("تعذر تجهيز محرك الطباعة: " + error.getMessage(), error);
            }
        });
    }
}
