// Sample reference script (owner decision 14): Selenium 4, Java, JUnit 5, WebDriverWait (AUTO-01).
// Flow: create an order in the "New Order" dialog and check the success message.
// Address and session (AUTO-05): APP_URL, and APP_STORAGE_STATE when the application needs a sign-in, from the environment.
// Credentials never appear in code. Selenium Manager finds the driver: no driver paths.
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.Cookie;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.SearchContext;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.json.Json;
import org.openqa.selenium.support.ui.WebDriverWait;

public class OrderTest {
    // Locators follow docs/locator-strategy.md (Selenium order): stable attributes by CSS, exact text with
    // normalize-space(.)= in the light DOM, never contains(). Stored as By, found again for each action.
    // Written for the demo app of this repository (npm run fixtures). Use the locators of your own application.
    private static final By DIALOG = By.cssSelector("[role='dialog']");
    private static final By NAME = By.cssSelector("#f-name input");
    private static final By DELIVERY_DATE = By.cssSelector("[placeholder='MM/DD/YYYY']");
    private static final By STAGE = By.cssSelector("#f-stage [role='combobox']");
    private static final By STAGE_CONFIRMED = By.xpath("//*[@role='option'][normalize-space(.)='Confirmed']");
    // Exact text: "Save" only, never "Save & New".
    private static final By SAVE = By.xpath(".//button[normalize-space(.)='Save']");
    private static final By SPINNERS = By.cssSelector("[role='progressbar']");
    private static final By TOAST_MESSAGE = By.cssSelector("[role='status']");

    private WebDriver driver;
    private WebDriverWait wait;
    private String baseUrl;

    @BeforeEach
    void open() throws IOException {
        baseUrl = System.getenv("APP_URL");
        Assertions.assertNotNull(baseUrl, "Set APP_URL to the address of the application.");
        driver = new ChromeDriver();
        wait = new WebDriverWait(driver, Duration.ofSeconds(20));
        driver.get(baseUrl);
        String state = System.getenv("APP_STORAGE_STATE");
        if (state != null) restoreSession(Path.of(state));
    }

    // The file of a saved session, in the Playwright storage state format: cookies and localStorage.
    @SuppressWarnings("unchecked")
    private void restoreSession(Path file) throws IOException {
        Map<String, Object> state = new Json().toType(Files.readString(file), Json.MAP_TYPE);
        String host = URI.create(driver.getCurrentUrl()).getHost();
        for (Map<String, Object> c : (List<Map<String, Object>>) state.getOrDefault("cookies", List.of())) {
            String domain = String.valueOf(c.get("domain")).replaceFirst("^\\.", "");
            if (!host.equals(domain) && !host.endsWith("." + domain)) continue;
            driver.manage().addCookie(new Cookie.Builder(String.valueOf(c.get("name")), String.valueOf(c.get("value")))
                .domain(domain).path(String.valueOf(c.get("path"))).build());
        }
        JavascriptExecutor js = (JavascriptExecutor) driver;
        Object origin = js.executeScript("return location.origin");
        for (Map<String, Object> o : (List<Map<String, Object>>) state.getOrDefault("origins", List.of())) {
            if (!origin.equals(o.get("origin"))) continue;
            for (Map<String, Object> item : (List<Map<String, Object>>) o.getOrDefault("localStorage", List.of())) {
                js.executeScript("localStorage.setItem(arguments[0], arguments[1])", item.get("name"), item.get("value"));
            }
        }
        driver.navigate().refresh();
    }

    @AfterEach
    void quit() {
        if (driver != null) driver.quit();
    }

    // Crosses shadow roots one host at a time; each hop is CSS only.
    SearchContext shadowPath(SearchContext start, String... hostCss) {
        SearchContext ctx = start;
        for (String css : hostCss) ctx = ctx.findElement(By.cssSelector(css)).getShadowRoot();
        return ctx;
    }

    // Exactly one visible match; two or more fail at once (the locator is wrong). Java 16+ for toList().
    WebElement visibleUnique(SearchContext ctx, By by) {
        return wait.until(d -> {
            List<WebElement> hits = ctx.findElements(by).stream().filter(WebElement::isDisplayed).toList();
            if (hits.size() > 1) throw new IllegalStateException(by + " matched " + hits.size() + " visible elements");
            return hits.isEmpty() ? null : hits.get(0);
        });
    }

    @Test
    @DisplayName("TC-001 Create an order with the required fields")
    void tc001CreateOrder() {
        String name = "Tracewright sample " + System.currentTimeMillis();
        driver.get(URI.create(baseUrl).resolve("/orders/new").toString());

        visibleUnique(visibleUnique(driver, DIALOG), NAME).sendKeys(name);
        // Dates use the recorded locale format (en-US here).
        visibleUnique(visibleUnique(driver, DIALOG), DELIVERY_DATE).sendKeys("12/31/2026");
        // Combobox: click it, then pick the option by its exact text.
        visibleUnique(visibleUnique(driver, DIALOG), STAGE).click();
        visibleUnique(driver, STAGE_CONFIRMED).click();
        visibleUnique(visibleUnique(driver, DIALOG), SAVE).click();

        // Wait for the outcome, never a fixed delay.
        wait.until(d -> d.findElements(SPINNERS).stream().noneMatch(WebElement::isDisplayed));
        Assertions.assertEquals("Order \"" + name + "\" was created.", visibleUnique(driver, TOAST_MESSAGE).getText().trim());
    }
}
