(() => {
    "use strict";

    // Runs before Entry's own scripts. No project data is changed or saved.
    const wrapped = new WeakSet();
    const observed = new WeakSet();

    function inWorkspace() {
        const workspace = /^\/ws(?:\/|$)/;
        if (workspace.test(location.pathname)) return true;
        try {
            return workspace.test(window.top.location.pathname);
        } catch (_) {
            return false;
        }
    }

    function prepare(entry, project) {
        if (!inWorkspace()) return;

        // Normal workspaces do not have the lecture TargetChecker.
        // Preserve the genuine implementation if one is available.
        if (typeof entry.registerAchievement !== "function") {
            entry.registerAchievement = () => {};
        }

        // Only patch generic parameter definitions used by this project.
        const objects = project && project.objects;
        if (!Array.isArray(objects)) return;
        for (const [type, label] of [
            ["function_param_string", "문자/숫자값"],
            ["function_param_boolean", "판단값"]
        ]) {
            const used = objects.some((object) => {
                const script = object && object.script;
                return typeof script === "string"
                    ? script.includes('"' + type + '"')
                    : Array.isArray(script) && JSON.stringify(script).includes('"' + type + '"');
            });
            const block = entry.block && entry.block[type];
            if (used && block && !block.params?.length) {
                block.params = [
                    { type: "Text", text: label },
                    { type: "Text", text: "1" }
                ];
            }
        }
    }

    function wrap(entry, original) {
        if (typeof original !== "function" || wrapped.has(original)) return original;
        function loadProject(...args) {
            prepare(entry, args[0]);
            return Reflect.apply(original, this, args);
        }
        wrapped.add(loadProject);
        return loadProject;
    }

    function observe(entry) {
        if (!entry || !["object", "function"].includes(typeof entry)) return;
        if (typeof entry.loadProject === "function") {
            if (!wrapped.has(entry.loadProject)) {
                entry.loadProject = wrap(entry, entry.loadProject);
            }
            return;
        }
        if (observed.has(entry)) return;
        const descriptor = Object.getOwnPropertyDescriptor(entry, "loadProject");
        if (descriptor && (!descriptor.configurable || !("value" in descriptor) || !descriptor.writable)) return;
        let value = entry.loadProject;
        Object.defineProperty(entry, "loadProject", {
            configurable: true,
            enumerable: descriptor ? descriptor.enumerable : true,
            get: () => value,
            set(next) {
                value = next;
                if (typeof next === "function") {
                    Object.defineProperty(entry, "loadProject", {
                        configurable: true,
                        enumerable: descriptor ? descriptor.enumerable : true,
                        writable: true,
                        value: wrap(entry, next)
                    });
                }
            }
        });
        observed.add(entry);
    }

    const descriptor = Object.getOwnPropertyDescriptor(window, "Entry");
    if (window.Entry) {
        observe(window.Entry);
    } else if (!descriptor || (descriptor.configurable && "value" in descriptor && descriptor.writable)) {
        let value = window.Entry;
        Object.defineProperty(window, "Entry", {
            configurable: true,
            enumerable: descriptor ? descriptor.enumerable : true,
            get: () => value,
            set(next) {
                value = next;
                if (next && ["object", "function"].includes(typeof next)) {
                    Object.defineProperty(window, "Entry", {
                        configurable: true,
                        enumerable: descriptor ? descriptor.enumerable : true,
                        writable: true,
                        value: next
                    });
                    observe(next);
                }
            }
        });
    }

    // Fallback for libraries exposing Entry via a property definition instead of assignment.
    const timer = setInterval(() => {
        try {
            observe(window.Entry);
            if (window.Entry && wrapped.has(window.Entry.loadProject)) clearInterval(timer);
        } catch (error) {
            console.warn("[Entry special-block compatibility]", error);
            clearInterval(timer);
        }
    }, 25);
    setTimeout(() => clearInterval(timer), 60000);
})();
