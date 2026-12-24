// Sample reference script (owner decision 14): Playwright for Java with JUnit 5 and PlaywrightAssertions (AUTO-01).
// Flow: create an order in the "New Order" dialog and check the success message.
// Address and session (AUTO-05): APP_URL, and APP_STORAGE_STATE when the application needs a sign-in, from the environment.
// Credentials never appear in code.
import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import com.microsoft.playwright.options.AriaRole;
import java.net.URI;
import java.nio.file.Paths;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

public class OrderTest {
    // Locators follow docs/locator-strategy.md: role + exact name, visible copies only, scoped to the dialog.
    // Written for the demo app of this repository (npm run fixtures). Use the locators of your own application.
    private static final String DIALOG = "[role=\"dialog\"]";
    private static final String SPINNERS = "[role=\"progressbar\"]";
    private static final String TOAST_MESSAGE = "[role=\"status\"]";

    private static Playwright playwright;
    private static Browser browser;
    private BrowserContext context;
    private Page page;
    private String baseUrl;

    @BeforeAll
    static void launch() {
        playwright = Playwright.create();
        browser = playwright.chromium().launch();
    }

    @AfterAll
    static void shutDown() {
        playwright.close();
    }

    @BeforeEach
    void open() {
        baseUrl = System.getenv("APP_URL");
        Assertions.assertNotNull(baseUrl, "Set APP_URL to the address of the application.");
        Browser.NewContextOptions options = new Browser.NewContextOptions();
        // The file of a saved session: npx playwright codegen --save-storage=<file> <address>
        String state = System.getenv("APP_STORAGE_STATE");
        if (state != null) options.setStorageStatePath(Paths.get(state));
        context = browser.newContext(options);
        page = context.newPage();
    }

    @AfterEach
    void closeContext() {
        context.close();
    }

    private Locator visible(String css) {
        return page.locator(css).filter(new Locator.FilterOptions().setVisible(true));
    }

    @Test
    @DisplayName("TC-001 Create an order with the required fields")
    void tc001CreateOrder() {
        String name = "Tracewright sample " + System.currentTimeMillis();
        page.navigate(URI.create(baseUrl).resolve("/orders/new").toString());
        Locator form = visible(DIALOG);
        assertThat(form).isVisible();

        form.getByRole(AriaRole.TEXTBOX, new Locator.GetByRoleOptions().setName("*Order Name").setExact(true)).fill(name);
        // Dates use the recorded locale format (en-US here).
        form.getByRole(AriaRole.TEXTBOX, new Locator.GetByRoleOptions().setName("*Delivery Date").setExact(true)).fill("12/31/2026");
        // Combobox: click it by its label, then pick the option by its exact name.
        form.getByRole(AriaRole.COMBOBOX, new Locator.GetByRoleOptions().setName("*Stage").setExact(true)).click();
        page.getByRole(AriaRole.OPTION, new Page.GetByRoleOptions().setName("Confirmed").setExact(true)).click();

        // "Save" only: exact matching keeps "Save & New" out.
        form.getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Save").setExact(true)).click();

        // Wait for the outcome, never a fixed delay.
        assertThat(visible(SPINNERS)).hasCount(0);
        assertThat(visible(TOAST_MESSAGE)).hasText("Order \"" + name + "\" was created.");
    }
}
