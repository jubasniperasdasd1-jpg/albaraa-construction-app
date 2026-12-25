package com.albaraa.contracting;

import android.content.Context;
import android.graphics.Color;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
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
    // A print WebView must remain alive until Android finishes or cancels its print job.
    private final List<WebView> activePrintViews =
        Collections.synchronizedList(new ArrayList<WebView>());

    private void releasePrintView(WebView view) {
        if (view == null) return;
        getActivity().runOnUiThread(() -> {
            activePrintViews.remove(view);
            view.stopLoading();
            view.setWebViewClient(null);
            view.destroy();
        });
    }

    private PrintDocumentAdapter createManagedAdapter(
        WebView view, String jobName
    ) {
        final PrintDocumentAdapter delegate = view.createPrintDocumentAdapter(jobName);
        return new PrintDocumentAdapter() {
            @Override
            public void onStart() {
                delegate.onStart();
            }

            @Override
            public void onLayout(
                PrintAttributes oldAttributes,
                PrintAttributes newAttributes,
                CancellationSignal cancellationSignal,
                LayoutResultCallback callback,
                Bundle extras
            ) {
                delegate.onLayout(oldAttributes, newAttributes, cancellationSignal, callback, extras);
            }

            @Override
            public void onWrite(
                PageRange[] pages,
                ParcelFileDescriptor destination,
                CancellationSignal cancellationSignal,
                WriteResultCallback callback
            ) {
                delegate.onWrite(pages, destination, cancellationSignal, callback);
            }

            @Override
            public void onFinish() {
                try {
                    delegate.onFinish();
                } finally {
                    releasePrintView(view);
                }
            }
        };
    }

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
            final WebView printView = new WebView(getContext());
            try {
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
                                releasePrintView(printView);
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
                            manager.print(jobName, createManagedAdapter(printView, jobName), attributes);
                            JSObject result = new JSObject();
                            result.put("started", true);
                            result.put("paperSize", "A5".equalsIgnoreCase(paperSize) ? "A5" : "A4");
                            call.resolve(result);
                        } catch (Exception error) {
                            releasePrintView(printView);
                            call.reject("تعذر بدء طباعة التقرير: " + error.getMessage(), error);
                        }
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request,
                                                android.webkit.WebResourceError error) {
                        if (request != null && request.isForMainFrame()) {
                            releasePrintView(printView);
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
                releasePrintView(printView);
                call.reject("تعذر تجهيز محرك الطباعة: " + error.getMessage(), error);
            }
        });
    }
}
