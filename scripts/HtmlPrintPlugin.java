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
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "HtmlPrint")
public class HtmlPrintPlugin extends Plugin {
    // A print WebView must remain alive until Android finishes or cancels its print job.
    private final List<WebView> activePrintViews =
        Collections.synchronizedList(new ArrayList<WebView>());

    private void releasePrintView(WebView view) {
        if (view == null) return;
        getActivity().runOnUiThread(() -> {
            activePrintViews.remove(view);
            ViewGroup parent = (view.getParent() instanceof ViewGroup) ? (ViewGroup) view.getParent() : null;
            if (parent != null) parent.removeView(view);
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

    // Ensure every native report has UTF-8 metadata and local Arabic font stylesheets.
    private String prepareArabicPrintHtml(String source) {
        String html = source;
        if (!html.toLowerCase().contains("<meta charset=")) {
            html = html.replaceFirst("(?i)<head([^>]*)>", "$0<meta charset=\"utf-8\">");
        }
        if (html.toLowerCase().contains("<base ")) {
            html = html.replaceFirst("(?i)<base[^>]*>", "<base href=\"file:///android_asset/public/\">");
        } else {
            html = html.replaceFirst("(?i)<head([^>]*)>", "$0<base href=\"file:///android_asset/public/\">");
        }
        StringBuilder assets = new StringBuilder();
        int[] weights = new int[] {400, 600, 700, 800, 900};
        for (int weight : weights) {
            String href = "vendor/cairo/arabic-" + weight + ".css";
            if (!html.contains(href)) assets.append("<link rel=\"stylesheet\" href=\"").append(href).append("\">");
        }
        assets.append("<style id=\"albaraa-native-pdf-arabic\">")
            .append("html,body{direction:rtl!important;text-align:right!important;}")
            .append("body,body *{font-family:'Cairo',Tahoma,Arial,sans-serif!important;letter-spacing:normal!important;font-kerning:normal!important;font-variant-ligatures:contextual!important;}")
            .append("h1,h2,h3,h4,p,div,section,article,li,th,td,label{unicode-bidi:plaintext;}")
            .append("table{max-width:100%!important;table-layout:fixed!important;border-collapse:collapse!important;}")
            .append("th,td{white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important;}")
            .append("[dir=\"ltr\"],bdi[dir=\"ltr\"]{direction:ltr!important;unicode-bidi:isolate!important;}")
            .append("</style>");
        return html.replaceFirst("(?i)<head([^>]*)>", "$0" + java.util.regex.Matcher.quoteReplacement(assets.toString()));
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

        final String preparedHtml = prepareArabicPrintHtml(html);
        getActivity().runOnUiThread(() -> {
            final WebView printView = new WebView(getActivity());
            try {
                activePrintViews.add(printView);
                // Android's WebView print adapter needs a laid-out, attached WebView.
                // Keep it invisible and non-interactive while it prepares the document.
                View decor = getActivity().getWindow().getDecorView();
                if (!(decor instanceof ViewGroup)) {
                    activePrintViews.remove(printView);
                    printView.destroy();
                    call.reject("تعذر تهيئة مساحة الطباعة داخل Android.");
                    return;
                }
                printView.setAlpha(0f);
                printView.setClickable(false);
                printView.setFocusable(false);
                printView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
                ((ViewGroup) decor).addView(printView, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                ));
                printView.setBackgroundColor(Color.WHITE);
                printView.getSettings().setJavaScriptEnabled(false);
                printView.getSettings().setDomStorageEnabled(false);
                printView.getSettings().setAllowFileAccess(true);
                printView.getSettings().setAllowContentAccess(false);
                final AtomicBoolean submitted = new AtomicBoolean(false);
                printView.setWebViewClient(new WebViewClient() {

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (!submitted.compareAndSet(false, true)) return;
                        // Give locally bundled Cairo fonts time to load before PDF layout.
                        view.postDelayed(() -> {
                            try {
                            PrintManager manager = (PrintManager)
                                getActivity().getSystemService(Context.PRINT_SERVICE);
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
                            android.print.PrintJob printJob = manager.print(
                                jobName, createManagedAdapter(printView, jobName), attributes
                            );
                            if (printJob == null) {
                                releasePrintView(printView);
                                call.reject("لم يُنشئ Android مهمة طباعة. تحقق من توفر خدمة الطباعة على الجهاز.");
                                return;
                            }
                            JSObject result = new JSObject();
                            result.put("started", true);
                            result.put("paperSize", "A5".equalsIgnoreCase(paperSize) ? "A5" : "A4");
                            call.resolve(result);
                        } catch (Exception error) {
                            releasePrintView(printView);
                            call.reject("تعذر بدء طباعة التقرير: " + error.getMessage(), error);
                        }
                        }, 650);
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
                // Reject instead of leaving the app indefinitely on "preparing" when WebView stalls.
                printView.postDelayed(() -> {
                    if (submitted.compareAndSet(false, true)) {
                        releasePrintView(printView);
                        call.reject("انتهت مهلة تجهيز صفحة الطباعة داخل Android. لم تُفتح نافذة الطباعة.");
                    }
                }, 12000);
                // Capacitor copies www into android_asset/public; this base URL resolves local Cairo fonts.
                printView.loadDataWithBaseURL(
                    "file:///android_asset/public/",
                    preparedHtml,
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
