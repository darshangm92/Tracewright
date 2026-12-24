// Sample reference script (owner decision 14): Selenium 4, C#, NUnit, WebDriverWait (AUTO-01).
// Flow: create an order in the "New Order" dialog and check the success message.
// Address and session (AUTO-05): APP_URL, and APP_STORAGE_STATE when the application needs a sign-in, from the environment.
// Credentials never appear in code. Selenium Manager finds the driver: no driver paths.
using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using NUnit.Framework;
using OpenQA.Selenium;
using OpenQA.Selenium.Chrome;
using OpenQA.Selenium.Support.UI;

[TestFixture]
public class OrderTests
{
    // Locators follow docs/locator-strategy.md (Selenium order): stable attributes by CSS, exact text with
    // normalize-space(.)= in the light DOM, never contains(). Stored as By, found again for each action.
    // Written for the demo app of this repository (npm run fixtures). Use the locators of your own application.
    private static readonly By Dialog = By.CssSelector("[role='dialog']");
    private static readonly By Name = By.CssSelector("#f-name input");
    private static readonly By DeliveryDate = By.CssSelector("[placeholder='MM/DD/YYYY']");
    private static readonly By Stage = By.CssSelector("#f-stage [role='combobox']");
    private static readonly By StageConfirmed = By.XPath("//*[@role='option'][normalize-space(.)='Confirmed']");
    // Exact text: "Save" only, never "Save & New".
    private static readonly By Save = By.XPath(".//button[normalize-space(.)='Save']");
    private static readonly By Spinners = By.CssSelector("[role='progressbar']");
    private static readonly By ToastMessage = By.CssSelector("[role='status']");

    private IWebDriver driver;
    private WebDriverWait wait;
    private string baseUrl;

    [SetUp]
    public void Open()
    {
        baseUrl = Environment.GetEnvironmentVariable("APP_URL")
            ?? throw new InvalidOperationException("Set APP_URL to the address of the application.");
        driver = new ChromeDriver();
        wait = new WebDriverWait(driver, TimeSpan.FromSeconds(20));
        driver.Navigate().GoToUrl(baseUrl);
        var state = Environment.GetEnvironmentVariable("APP_STORAGE_STATE");
        if (state != null) RestoreSession(state);
    }

    // The file of a saved session, in the Playwright storage state format: cookies and localStorage.
    private void RestoreSession(string file)
    {
        using var state = JsonDocument.Parse(File.ReadAllText(file));
        var host = new Uri(driver.Url).Host;
        foreach (var c in state.RootElement.GetProperty("cookies").EnumerateArray())
        {
            var domain = c.GetProperty("domain").GetString().TrimStart('.');
            if (host != domain && !host.EndsWith("." + domain)) continue;
            driver.Manage().Cookies.AddCookie(new Cookie(c.GetProperty("name").GetString(), c.GetProperty("value").GetString(), domain, c.GetProperty("path").GetString(), null));
        }
        var js = (IJavaScriptExecutor)driver;
        var origin = (string)js.ExecuteScript("return location.origin");
        foreach (var o in state.RootElement.GetProperty("origins").EnumerateArray().Where(o => o.GetProperty("origin").GetString() == origin))
        {
            foreach (var item in o.GetProperty("localStorage").EnumerateArray())
            {
                js.ExecuteScript("localStorage.setItem(arguments[0], arguments[1])", item.GetProperty("name").GetString(), item.GetProperty("value").GetString());
            }
        }
        driver.Navigate().Refresh();
    }

    [TearDown]
    public void Quit()
    {
        driver?.Quit();
        driver?.Dispose();
    }

    // Crosses shadow roots one host at a time; each hop is CSS only.
    private static ISearchContext ShadowPath(ISearchContext start, params string[] hostCss)
    {
        var ctx = start;
        foreach (var css in hostCss) ctx = ctx.FindElement(By.CssSelector(css)).GetShadowRoot();
        return ctx;
    }

    // Exactly one visible match; two or more fail at once (the locator is wrong).
    private IWebElement VisibleUnique(ISearchContext ctx, By by)
    {
        return wait.Until(_ =>
        {
            var hits = ctx.FindElements(by).Where(e => e.Displayed).ToList();
            if (hits.Count > 1) throw new InvalidOperationException($"{by} matched {hits.Count} visible elements");
            return hits.Count == 1 ? hits[0] : null;
        });
    }

    [Test, Description("TC-001 Create an order with the required fields")]
    public void TC001_CreateOrder()
    {
        var name = $"Tracewright sample {DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        driver.Navigate().GoToUrl(new Uri(new Uri(baseUrl), "/orders/new"));

        VisibleUnique(VisibleUnique(driver, Dialog), Name).SendKeys(name);
        // Dates use the recorded locale format (en-US here).
        VisibleUnique(VisibleUnique(driver, Dialog), DeliveryDate).SendKeys("12/31/2026");
        // Combobox: click it, then pick the option by its exact text.
        VisibleUnique(VisibleUnique(driver, Dialog), Stage).Click();
        VisibleUnique(driver, StageConfirmed).Click();
        VisibleUnique(VisibleUnique(driver, Dialog), Save).Click();

        // Wait for the outcome, never a fixed delay.
        wait.Until(d => !d.FindElements(Spinners).Any(e => e.Displayed));
        Assert.That(VisibleUnique(driver, ToastMessage).Text.Trim(), Is.EqualTo($"Order \"{name}\" was created."));
    }
}
