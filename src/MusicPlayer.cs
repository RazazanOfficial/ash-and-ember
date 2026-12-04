using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Media;
using System.Windows.Threading;

internal sealed class MusicPlayer : IDisposable
{
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private readonly Dispatcher dispatcher = Dispatcher.CurrentDispatcher;
    private readonly MediaPlayer media = new MediaPlayer();
    private FileStream playbackLock;
    private bool repeat;

    [STAThread]
    public static void Main()
    {
        Console.InputEncoding = new UTF8Encoding(false);
        Console.OutputEncoding = new UTF8Encoding(false);
        using (var player = new MusicPlayer()) player.Run();
    }

    private void Run()
    {
        media.MediaOpened += (sender, args) => Report("playing", "");
        media.MediaFailed += (sender, args) => Fail(args.ErrorException.Message);
        media.MediaEnded += (sender, args) =>
        {
            if (repeat)
            {
                media.Position = TimeSpan.Zero;
                media.Play();
            }
            else
            {
                Report("ended", "");
                Shutdown();
            }
        };
        Task.Run(() =>
        {
            try
            {
                string line;
                while ((line = Console.ReadLine()) != null)
                {
                    var command = json.Deserialize<Dictionary<string, object>>(line);
                    dispatcher.Invoke(() => Handle(command));
                    if (dispatcher.HasShutdownStarted) return;
                }
            }
            catch (TaskCanceledException) { }
            catch (Exception ex) { dispatcher.Invoke(() => Fail(ex.Message)); }
            finally { Shutdown(); }
        });
        Dispatcher.Run();
    }

    private void Handle(Dictionary<string, object> command)
    {
        try
        {
            switch ((string)command["kind"])
            {
                case "play":
                    if (playbackLock == null)
                    {
                        try
                        {
                            playbackLock = File.Open((string)command["lockPath"], FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
                        }
                        catch (IOException)
                        {
                            Report("busy", "Another VS Code window owns music playback.");
                            Shutdown();
                            return;
                        }
                    }
                    media.Close();
                    SetOptions(command);
                    media.Open(new Uri(Path.GetFullPath((string)command["path"])));
                    media.Play();
                    break;
                case "options":
                    SetOptions(command);
                    break;
                case "quit":
                    media.Stop();
                    Shutdown();
                    break;
            }
        }
        catch (Exception ex) { Fail(ex.Message); }
    }

    private void SetOptions(Dictionary<string, object> command)
    {
        media.Volume = Math.Max(0, Math.Min(1, Convert.ToDouble(command["volume"], CultureInfo.InvariantCulture)));
        repeat = (bool)command["repeat"];
    }

    private void Fail(string message)
    {
        Report("error", message);
        Shutdown();
    }

    private void Report(string kind, string message)
    {
        Console.WriteLine(json.Serialize(new { kind, message }));
    }

    private void Shutdown()
    {
        if (!dispatcher.HasShutdownStarted) dispatcher.BeginInvokeShutdown(DispatcherPriority.Send);
    }

    public void Dispose()
    {
        media.Close();
        if (playbackLock != null) playbackLock.Dispose();
    }
}
