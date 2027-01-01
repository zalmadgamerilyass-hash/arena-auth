using Microsoft.EntityFrameworkCore;
using BlackoutAuth.Server.Data;
using System.Text.Json.Serialization;

var builder = WebApplication.CreateBuilder(args);

// Configure SQLite Database
string dbPath = Path.Combine(AppContext.BaseDirectory, "blackout_auth.db");
builder.Services.AddDbContext<AuthDbContext>(options =>
{
    options.UseSqlite($"Data Source={dbPath}");
});

// Add Controllers & JSON options
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
        options.JsonSerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
    });

// Enable CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAll", policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyMethod()
              .AllowAnyHeader();
    });
});

// Port configuration (e.g. 5000 or port from env/commandline)
var port = Environment.GetEnvironmentVariable("PORT") ?? "5000";
builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

var app = builder.Build();

// Initialize Database & Seed default admin / demo app
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AuthDbContext>();
    AuthDbContext.InitializeSeedData(db);
}

app.UseCors("AllowAll");

// GLOBAL DEVELOPER CREDIT HEADERS
app.Use(async (context, next) =>
{
    context.Response.Headers.Append("X-Developer", "VINI");
    context.Response.Headers.Append("X-Powered-By", "EMPIRE X - Developed by VINI");
    await next();
});

// Configure static files & MIME types so browsers can download .hpp, .cs, .dll directly
var contentTypeProvider = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
contentTypeProvider.Mappings[".hpp"] = "text/plain";
contentTypeProvider.Mappings[".h"] = "text/plain";
contentTypeProvider.Mappings[".cs"] = "text/plain";
contentTypeProvider.Mappings[".dll"] = "application/octet-stream";

app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = contentTypeProvider,
    ServeUnknownFileTypes = true,
    DefaultContentType = "application/octet-stream"
});

app.UseRouting();
app.UseAuthorization();

app.MapControllers();

// Fallback to index.html for dashboard single-page navigation
app.MapFallbackToFile("index.html");

Console.WriteLine("==========================================================");
Console.WriteLine("          ⚡ EMPIRE X SERVER STARTED ⚡             ");
Console.WriteLine("==========================================================");
Console.WriteLine("  API Endpoint:       http://localhost:5000/api/v1/auth   ");
Console.WriteLine("  Admin Web Panel:    http://localhost:5000/index.html    ");
Console.WriteLine("  *** Login to admin panel with your credentials ***      ");
Console.WriteLine("  Default App Name:   EmpireXApp                        ");
Console.WriteLine("  Default Secret:     cheat_secret_9999a8b7c6d5e4f321 ");
Console.WriteLine("==========================================================");

// Run the Discord bot next to the server when DISCORD_TOKEN is set
app.Lifetime.ApplicationStarted.Register(() => _ = RunDiscordBotAsync(port, app.Lifetime.ApplicationStopping));

app.Run();

static async Task RunDiscordBotAsync(string port, CancellationToken stopping)
{
    string botDir = Path.Combine(AppContext.BaseDirectory, "bot");
    if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("DISCORD_TOKEN")) || !File.Exists(Path.Combine(botDir, "index.js")))
    {
        Console.WriteLine("[Bot] Not started: DISCORD_TOKEN is not set.");
        return;
    }

    while (!stopping.IsCancellationRequested)
    {
        try
        {
            var start = new System.Diagnostics.ProcessStartInfo("node") { WorkingDirectory = botDir, UseShellExecute = false };
            start.ArgumentList.Add("--max-old-space-size=64");
            start.ArgumentList.Add("index.js");
            start.Environment["API_BASE_URL"] = $"http://127.0.0.1:{port}/api/bot";
            start.Environment["BOT_SECRET"] = BlackoutAuth.Server.Controllers.BotController.BotSecret;

            using var bot = System.Diagnostics.Process.Start(start)!;
            using var killOnStop = stopping.Register(() => { try { bot.Kill(); } catch { } });
            await bot.WaitForExitAsync(stopping);
            Console.WriteLine($"[Bot] Stopped with code {bot.ExitCode}. Restarting in 60 seconds.");
            await Task.Delay(TimeSpan.FromSeconds(60), stopping);
        }
        catch (OperationCanceledException) { return; }
        catch (Exception ex)
        {
            Console.WriteLine($"[Bot] Could not start: {ex.Message}");
            return;
        }
    }
}
