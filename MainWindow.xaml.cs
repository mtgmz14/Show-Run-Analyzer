using System;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Windows;
using Microsoft.Win32;

namespace ShowRunAnalyzer;

/// <summary>
/// Interaction logic for MainWindow.xaml
/// </summary>
public partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        InitializeWebView();
    }

    private async void InitializeWebView()
    {
        try
        {
            // Set browser user data folder in local appdata to prevent startup permission failures
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string userDataFolder = Path.Combine(appData, "ShowRunAnalyzer", "WebView2UserData");

            var env = await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null, userDataFolder);
            await webView.EnsureCoreWebView2Async(env);

            // Clean default menus and turn off debugger options
            webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
            webView.CoreWebView2.Settings.AreDevToolsEnabled = false;

            // Register IPC message receiver
            webView.CoreWebView2.WebMessageReceived += WebView_WebMessageReceived;

            // Load relative index.html file
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string indexPath = Path.Combine(baseDir, "index.html");

            if (File.Exists(indexPath))
            {
                webView.Source = new Uri(indexPath);
            }
            else
            {
                MessageBox.Show($"Błąd: Nie znaleziono pliku '{indexPath}'. Upewnij się, że pliki interfejsu (index.html, style.css, etc.) są w tym samym katalogu.", "Błąd wczytywania zasobów");
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show("Błąd inicjalizacji silnika WebView2: " + ex.Message, "Błąd startu aplikacji");
        }
    }

    private void WebView_WebMessageReceived(object? sender, Microsoft.Web.WebView2.Core.CoreWebView2WebMessageReceivedEventArgs e)
    {
        string messageString = e.TryGetWebMessageAsString();
        if (string.IsNullOrEmpty(messageString)) return;

        try
        {
            // Parse IPC messages sent by JS frontend
            using (var doc = JsonDocument.Parse(messageString))
            {
                var root = doc.RootElement;
                if (root.TryGetProperty("action", out var actionProp))
                {
                    string action = actionProp.GetString() ?? "";
                    if (action == "selectFile")
                    {
                        string target = "primary";
                        if (root.TryGetProperty("target", out var targetProp))
                        {
                            target = targetProp.GetString() ?? "primary";
                        }
                        HandleSelectFile(target);
                    }
                }
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show("Błąd komunikacji wewnętrznej: " + ex.Message);
        }
    }

    private void HandleSelectFile(string target)
    {
        var openFileDialog = new OpenFileDialog
        {
            Title = "Wybierz plik konfiguracyjny Cisco",
            Filter = "Cisco Config Files (*.txt;*.cfg;*.log;*.conf)|*.txt;*.cfg;*.log;*.conf|All files (*.*)|*.*",
            Multiselect = false
        };

        if (openFileDialog.ShowDialog() == true)
        {
            string filePath = openFileDialog.FileName;
            try
            {
                string content = File.ReadAllText(filePath, Encoding.UTF8);
                string fileName = Path.GetFileName(filePath);

                var response = new
                {
                    success = true,
                    target = target,
                    file_name = fileName,
                    content = content
                };

                string jsonResponse = JsonSerializer.Serialize(response);
                webView.CoreWebView2.PostWebMessageAsString(jsonResponse);
            }
            catch (Exception ex)
            {
                var errorResponse = new
                {
                    success = false,
                    target = target,
                    error = ex.Message
                };
                string jsonResponse = JsonSerializer.Serialize(errorResponse);
                webView.CoreWebView2.PostWebMessageAsString(jsonResponse);
            }
        }
        else
        {
            var cancelledResponse = new
            {
                success = false,
                target = target,
                cancelled = true
            };
            string jsonResponse = JsonSerializer.Serialize(cancelledResponse);
            webView.CoreWebView2.PostWebMessageAsString(jsonResponse);
        }
    }
}