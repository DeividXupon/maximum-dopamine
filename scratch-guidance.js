const setScratchGuidance = (() => {
  const panel = document.querySelector(".scratch-guidance");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const steps = {
    open: "Arraste a tesoura para a direita.",
    choose: "Escolha uma das quatro cartas.",
    scratch: "Arraste sobre a carta para raspar.",
  };
  let currentStep;
  let pending;

  return (nextStep) => {
    if (nextStep === currentStep) return;
    currentStep = nextStep;
    const leaving = pending !== undefined;
    window.clearTimeout(pending);

    function showNextStep() {
      pending = undefined;
      const copy = steps[nextStep] ?? "";
      panel.textContent = copy;
      panel.toggleAttribute("data-visible", Boolean(copy));
    }

    if (!reducedMotion.matches && (leaving || panel.hasAttribute("data-visible"))) {
      panel.removeAttribute("data-visible");
      pending = window.setTimeout(showNextStep, 170);
    } else {
      showNextStep();
    }
  };
})();
