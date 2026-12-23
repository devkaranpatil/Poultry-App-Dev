import { expect, test, type Page } from "@playwright/test";
import { configureSetup, goToStep, openPart, signUp, trackPageErrors } from "./helpers";

type Project = (name: string, centre?: boolean) => { x: number; y: number } | null;

async function waitForScene(page: Page) {
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-build-stage", "6", { timeout: 30_000 });
}

/** Where a named scene object appears on screen (page pixels). */
async function screenPosition(page: Page, name: string, centre = false) {
  const point = await page.evaluate(
    ([target, middle]) => (window as unknown as { __farmProject: Project }).__farmProject(target, middle),
    [name, centre] as const
  );
  expect(point, `${name} is in the scene`).not.toBeNull();
  return point!;
}

const sceneOption = (page: Page, key: string) =>
  page.evaluate((field) => {
    const scene = (window as unknown as { __farmScene: { getObjectByName: (name: string) => { userData: Record<string, unknown> } } }).__farmScene;
    return scene.getObjectByName("farm-model").userData[field];
  }, key);

const hasHandle = (page: Page, name: string) =>
  page.evaluate(
    (target) =>
      Boolean((window as unknown as { __farmScene: { getObjectByName: (name: string) => unknown } }).__farmScene.getObjectByName(target)),
    name
  );

/** Waits until the camera has finished moving: the model stays put on screen between two looks. */
async function waitForCameraToSettle(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const { x, y } = await screenPosition(page, "farm-model");
      const now = `${Math.round(x)},${Math.round(y)}`;
      const still = now === last;
      last = now;
      return still;
    }, { intervals: [250] })
    .toBe(true);
}

/** Handles show for the selected part only, as in Blender; opening a part selects it. The picture makes room for the panel first. */
async function selectPart(page: Page, name: string) {
  await openPart(page, name);
  await waitForCameraToSettle(page);
}

const dimensions = async (page: Page) => {
  const text = (await page.getByTestId("farm-picture").getAttribute("data-size")) ?? "";
  const [length, width, ridge] = text.split("x").map((part) => parseFloat(part));
  return { length, width, ridge };
};

test("the recommended shed builds its model before a location is chosen", async ({ page }) => {
  // The location only feeds the money steps; the model must not wait for it.
  await signUp(page);
  await page.getByRole("button", { name: /Use recommended/i }).click();
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-build-stage", "6", { timeout: 30_000 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as unknown as { __farmScene?: { getObjectByName: (name: string) => unknown } }).__farmScene;
        return Boolean(scene?.getObjectByName("farm-model"));
      })
    )
    .toBe(true);
});

test.describe("editing the model in 3D", () => {
  test.beforeEach(async ({ page }) => {
    await signUp(page);
    await configureSetup(page);
    // Choosing the place left its panel open; the tests start with nothing open.
    await page.getByTestId("part-editor").getByRole("button", { name: "Close" }).click();
    await waitForScene(page);
    // The camera moves as the picture gets its room; measure the model on screen only once it has arrived.
    await waitForCameraToSettle(page);
  });

  test("dragging the end handle changes the length everywhere", async ({ page }) => {
    const errors = trackPageErrors(page);
    const before = await dimensions(page);
    expect(before.length).toBe(14);

    await selectPart(page, "Size");
    await expect.poll(() => hasHandle(page, "handle-length")).toBe(true);
    const handle = await screenPosition(page, "handle-length");
    const centre = await screenPosition(page, "farm-model");
    // Drag away from the middle of the house, which lengthens it.
    const dx = handle.x - centre.x;
    const dy = handle.y - centre.y;
    const norm = Math.hypot(dx, dy) || 1;
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + (dx / norm) * 60, handle.y + (dy / norm) * 60, { steps: 12 });
    await page.mouse.up();

    await expect.poll(async () => (await dimensions(page)).length).toBeGreaterThan(14);
    const after = await dimensions(page);
    expect(Number.isInteger(after.length * 2)).toBe(true); // snaps to half metres (SNAP_STEP.length)
    expect(after.width).toBe(before.width);

    // The sidebar and the scene stay in step with the drag.
    await expect(page.getByTestId("part-editor").getByRole("spinbutton", { name: "Length (m)" })).toHaveValue(String(after.length));
    expect(errors).toEqual([]);
  });

  test("Escape during a drag puts the size back and leaves nothing to undo", async ({ page }) => {
    await selectPart(page, "Size");
    await expect.poll(() => hasHandle(page, "handle-length")).toBe(true);
    const handle = await screenPosition(page, "handle-length");
    const centre = await screenPosition(page, "farm-model");
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + (handle.x - centre.x) / 3, handle.y + (handle.y - centre.y) / 3, { steps: 8 });
    await expect.poll(async () => (await dimensions(page)).length).toBeGreaterThan(14);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await dimensions(page)).length).toBe(14);
    await page.mouse.up();
    // The drag is no step of its own: undo and redo have nothing of it to bring back.
    await expect(page.getByTestId("viewport-redo")).toBeDisabled();
    await page.keyboard.press("Control+z");
    expect((await dimensions(page)).length).toBe(14);
  });

  test("dragging a handle does not orbit the camera", async ({ page }) => {
    await selectPart(page, "Size");
    await expect.poll(() => hasHandle(page, "handle-width")).toBe(true);
    const handle = await screenPosition(page, "handle-width");
    const house = await screenPosition(page, "farm-model");
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + 40, handle.y + 10, { steps: 8 });
    await page.mouse.up();
    // With the camera held still the house stays where it was on screen, unless the model grew around its centre.
    const after = await screenPosition(page, "farm-model");
    expect(Math.abs(after.x - house.x)).toBeLessThan(2);
    expect(Math.abs(after.y - house.y)).toBeLessThan(2);
  });

  test("the size editor steps and clamps dimensions", async ({ page }) => {
    await openPart(page, "Size");
    const editor = page.getByTestId("part-editor");
    await expect(editor).toHaveAttribute("data-part", "size");

    await editor.getByRole("button", { name: "More: Length (m)" }).click();
    await expect.poll(async () => (await dimensions(page)).length).toBe(14.5);

    const width = editor.getByRole("spinbutton", { name: /Width/ });
    await width.fill("500");
    await width.blur();
    await expect.poll(async () => (await dimensions(page)).width).toBe(18); // the supported maximum

    const eaves = editor.getByRole("spinbutton", { name: /Eaves/ });
    await eaves.fill("9");
    await eaves.blur();
    await expect(eaves).toHaveValue("3.5"); // the tallest eaves the planner supports
  });

  test("G and S change sizes from the keyboard, like Blender", async ({ page }) => {
    await selectPart(page, "Size");
    // Scale along X (the width) by a typed factor, then confirm.
    await page.keyboard.press("s");
    await page.keyboard.press("x");
    await page.keyboard.type("2");
    await expect(page.getByTestId("drag-readout")).toContainText("Scale");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await dimensions(page)).width).toBe(14);
    await expect(page.getByTestId("drag-readout")).toHaveCount(0);

    // Grab along Y (the length) by a typed amount, then cancel: nothing changes.
    await page.keyboard.press("g");
    await page.keyboard.press("y");
    await page.keyboard.type("6");
    await expect.poll(async () => (await dimensions(page)).length).toBe(20);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await dimensions(page)).length).toBe(14);

    // The confirmed scale is one undo step.
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await dimensions(page)).width).toBe(7);
  });

  test("the surroundings follow the location, only landscapes found there can be picked, and a pick and the hour stay after a reload", async ({ page }) => {
    const picker = page.getByTestId("view-menu");
    // Pune is on the Deccan plateau; Auto follows the location.
    await expect(picker).toHaveAttribute("data-environment", "deccan");

    await picker.click();
    const panel = page.getByTestId("view-panel");
    await expect(panel.getByRole("radiogroup", { name: "Landscape" }).getByRole("radio", { name: /^Auto/ })).toBeChecked();
    await expect(panel).toContainText("Deccan plateau for Pune");
    // Desert is not found around Pune, so it cannot be picked; the green hills of the Ghats can.
    await expect(page.getByTestId("landscape-arid")).toBeDisabled();
    await page.getByTestId("landscape-hills").click();
    await expect(picker).toHaveAttribute("data-environment", "hills");
    await expect(panel.getByRole("radiogroup", { name: "Landscape" }).getByRole("radio", { name: /^Auto/ })).not.toBeChecked();
    // The time slider: End is midnight.
    const time = page.getByTestId("sky-bar").getByRole("slider", { name: "Time of day" });
    await time.press("End");
    await expect(picker).toHaveAttribute("data-phase", "night");

    await page.reload();
    await waitForScene(page);
    await expect(picker).toHaveAttribute("data-environment", "hills");
    await expect(picker).toHaveAttribute("data-phase", "night");

    await picker.click();
    await panel.getByRole("radiogroup", { name: "Landscape" }).getByRole("radio", { name: /^Auto/ }).click();
    await expect(picker).toHaveAttribute("data-environment", "deccan");
  });

  test("the ridge handle shows once the roof is selected", async ({ page }) => {
    await expect.poll(() => hasHandle(page, "handle-ridgeHeight")).toBe(false); // nothing selected yet
    await selectPart(page, "Roof");
    await expect.poll(() => hasHandle(page, "handle-ridgeHeight")).toBe(true);
  });

  test("clicking a part in the 3D view opens its editor", async ({ page }) => {
    // The door sits in the middle of the front wall; a click that lands on it selects it.
    await page.keyboard.press("6");
    await page.waitForTimeout(1200);
    const door = await screenPosition(page, "entry-door", true);
    await page.mouse.click(door.x, door.y);
    await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "entry");
  });

  test("view mode hides the handles, and edit mode brings them back", async ({ page }) => {
    await selectPart(page, "Size");
    await expect.poll(() => hasHandle(page, "handle-length")).toBe(true);
    // Tab switches between looking and editing while nothing else has the focus.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Tab");
    await expect.poll(() => hasHandle(page, "handle-length")).toBe(false);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Tab");
    await selectPart(page, "Size");
    await expect.poll(() => hasHandle(page, "handle-length")).toBe(true);
  });

  test("the open part stands beside the model and follows the 3D selection", async ({ page }) => {
    await openPart(page, "Size");
    const sidebar = page.getByTestId("part-editor");
    const canvas = page.getByTestId("scene-canvas");
    const [side, view] = [(await sidebar.boundingBox())!, (await canvas.boundingBox())!];
    expect(side.x).toBeGreaterThanOrEqual(view.x + view.width - 1); // beside the model, not over it
    // Choosing a part on the model (here through the editor hook) opens it.
    await page.evaluate(() => (window as unknown as { __farmEditor: { select: (part: string) => void } }).__farmEditor.select("entry"));
    await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "entry");
    await expect(page.getByRole("group", { name: "Parts of the farm" }).getByRole("button", { name: "Entry", exact: true })).toHaveAttribute("aria-pressed", "true");
  });
  test("choosing a PUF roof and automatic curtains warns that no published price exists", async ({ page }) => {
    await openPart(page, "Roof sheet");
    await page.getByTestId("part-editor").getByRole("radio", { name: "PUF panel" }).click();
    await openPart(page, "Side walls");
    await page.getByTestId("part-editor").getByRole("radio", { name: "Mesh, automatic curtains" }).click();
    await expect(page.getByText("Up to date")).toBeVisible();

    await goToStep(page, "Cost");
    const note = page.getByTestId("unsourced-rates");
    await expect(note).toContainText("No published price exists");
    await expect(note).toContainText("puf-panel");
    await expect(note).toContainText("automatic curtains");

    // Back to the standard choices: only the footbath's assumed price is left. Returning keeps the model fully built.
    await goToStep(page, "Design");
    await waitForScene(page);
    await openPart(page, "Roof sheet");
    await page.getByTestId("part-editor").getByRole("radio", { name: "GI sheet" }).click();
    await openPart(page, "Side walls");
    await page.getByTestId("part-editor").getByRole("radio", { name: "Mesh and curtains" }).click();
    await expect(page.getByText("Up to date")).toBeVisible();
    await goToStep(page, "Cost");
    await expect(page.getByTestId("unsourced-rates")).not.toContainText("puf-panel");
  });
});
