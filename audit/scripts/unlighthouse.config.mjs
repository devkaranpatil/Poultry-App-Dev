// One page at a time, so pages do not compete for CPU and skew the performance scores.
export default {
  puppeteerClusterOptions: { maxConcurrency: 1 },
  scanner: { samples: 1, dynamicSampling: false, skipJavascript: false },
};
