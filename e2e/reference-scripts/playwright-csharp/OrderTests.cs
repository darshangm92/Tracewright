// Sample reference script (owner decision 14): Playwright for .NET, Microsoft.Playwright.NUnit PageTest (AUTO-01).
// Flow: create an order in the "New Order" dialog and check the success message.
// Address and session (AUTO-05): APP_URL, and APP_STORAGE_STATE when the application needs a sign-in, from the environment.
// Credentials never appear in code.
using System;
using System.Threading.Tasks;
using Microsoft.Playwright;
using Microsoft.Playwright.NUnit;
using NUnit.Framework;

[Parallelizable(ParallelScope.Self)]
[TestFixture]
public class OrderTests : PageTest
{
    // Locators follow docs/locator-strategy.md: role + exact name, visible copies only, scoped to the dialog.
    // Written for the demo app of this repository (npm run fixtures). Use the locators of your own application.
    private const string DialogCss = "[role=\"dialog\"]";
    private const string SpinnersCss = "[role=\"progressbar\"]";
    private const string ToastMessageCss = "[role=\"status\"]";

    private ILocator Visible(string css) => Page.Locator(css).Filter(new() { Visible = true });

    // The file of a saved session: npx playwright codegen --save-storage=<file> <address>
    public override BrowserNewContextOptions ContextOptions() => new()
    {
        StorageStatePath = Environment.GetEnvironmentVariable("APP_STORAGE_STATE"),
    };

    private static string BaseUrl => Environment.GetEnvironmentVariable("APP_URL")
        ?? throw new InvalidOperationException("Set APP_URL to the address of the application.");

    [Test, Description("TC-001 Create an order with the required fields")]
    public async Task TC001_CreateOrder()
    {
        var name = $"Tracewright sample {DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        await Page.GotoAsync(new Uri(new Uri(BaseUrl), "/orders/new").ToString());
        var form = Visible(DialogCss);
        await Expect(form).ToBeVisibleAsync();

        await form.GetByRole(AriaRole.Textbox, new() { Name = "*Order Name", Exact = true }).FillAsync(name);
        // Dates use the recorded locale format (en-US here).
        await form.GetByRole(AriaRole.Textbox, new() { Name = "*Delivery Date", Exact = true }).FillAsync("12/31/2026");
        // Combobox: click it by its label, then pick the option by its exact name.
        await form.GetByRole(AriaRole.Combobox, new() { Name = "*Stage", Exact = true }).ClickAsync();
        await Page.GetByRole(AriaRole.Option, new() { Name = "Confirmed", Exact = true }).ClickAsync();

        // "Save" only: exact matching keeps "Save & New" out.
        await form.GetByRole(AriaRole.Button, new() { Name = "Save", Exact = true }).ClickAsync();

        // Wait for the outcome, never a fixed delay.
        await Expect(Visible(SpinnersCss)).ToHaveCountAsync(0);
        await Expect(Visible(ToastMessageCss)).ToHaveTextAsync($"Order \"{name}\" was created.");
    }
}
