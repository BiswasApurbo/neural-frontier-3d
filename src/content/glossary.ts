export interface Term {
  term: string;
  meaning: string;
  /** Module where the term comes alive. */
  slug: string;
}

export const glossary: readonly Term[] = [
  { term: "Activation", meaning: "How strongly one neuron responds to what it receives. Zero means it stays quiet.", slug: "neural-network" },
  { term: "Agent", meaning: "The learner in reinforcement learning. It acts, sees what happens, and adjusts.", slug: "reinforcement-learning" },
  { term: "Attention", meaning: "A way for each word to decide how much every other word matters to it.", slug: "attention" },
  { term: "Attention head", meaning: "One separate set of attention weights. Several heads can each look for a different kind of link.", slug: "attention" },
  { term: "Centroid", meaning: "The middle point of a group, found by averaging its members.", slug: "clustering" },
  { term: "Classifier", meaning: "A model that sorts things into groups, such as spam or not spam.", slug: "decision-boundary" },
  { term: "Client drift", meaning: "When devices training on different data pull their copies of the model in different directions.", slug: "federated-learning" },
  { term: "Decision boundary", meaning: "The line where a classifier switches from one answer to the other.", slug: "decision-boundary" },
  { term: "Degree", meaning: "The highest power in a polynomial. A higher degree allows a curve with more bends.", slug: "overfitting" },
  { term: "Discount", meaning: "How much a reward later is worth compared with the same reward now.", slug: "reinforcement-learning" },
  { term: "Divergence", meaning: "When training steps are too big and the error grows without end.", slug: "gradient-descent" },
  { term: "Epsilon", meaning: "The share of moves an agent makes at random, to discover things it has not tried.", slug: "reinforcement-learning" },
  { term: "Federated averaging", meaning: "Combining models trained on separate devices by averaging them, giving more weight to devices with more data.", slug: "federated-learning" },
  { term: "Forward pass", meaning: "Sending an input through every layer of a network to get an answer.", slug: "neural-network" },
  { term: "Gradient", meaning: "The slope of the loss. It says which way is uphill and how steep it is.", slug: "gradient-descent" },
  { term: "Inertia", meaning: "In k-means, the total squared distance from each point to its centroid. Lower means tighter groups.", slug: "clustering" },
  { term: "K-nearest neighbours", meaning: "A classifier that lets the closest known points vote.", slug: "decision-boundary" },
  { term: "Layer", meaning: "A group of neurons that work side by side and pass their results on.", slug: "neural-network" },
  { term: "Learning rate", meaning: "How big a step the model takes each time it adjusts itself.", slug: "gradient-descent" },
  { term: "Logistic regression", meaning: "A classifier that draws one straight line and turns the distance from it into a probability.", slug: "decision-boundary" },
  { term: "Loss", meaning: "A number that says how wrong a model is. Training tries to make it small.", slug: "gradient-descent" },
  { term: "Momentum", meaning: "Keeping some speed from earlier steps, so repeated pushes in one direction add up.", slug: "gradient-descent" },
  { term: "Neuron", meaning: "A tiny calculator that adds up its weighted inputs and passes on the result.", slug: "neural-network" },
  { term: "Non-IID data", meaning: "When each device holds a different kind of data, instead of a fair sample of everything.", slug: "federated-learning" },
  { term: "Overfitting", meaning: "Memorising the training examples, noise included, and doing badly on new ones.", slug: "overfitting" },
  { term: "Q-value", meaning: "The total reward an agent expects from taking one action in one place.", slug: "reinforcement-learning" },
  { term: "Regularisation", meaning: "A penalty for extreme settings that keeps a model simpler and smoother.", slug: "overfitting" },
  { term: "Softmax", meaning: "Turns any list of scores into shares that add up to 1.", slug: "attention" },
  { term: "Test error", meaning: "The error on data the model never saw while training. This is the number that counts.", slug: "overfitting" },
  { term: "Token", meaning: "One piece of text a model works with, such as a word.", slug: "attention" },
  { term: "Training error", meaning: "The error on the examples the model learned from. It can look better than the truth.", slug: "overfitting" },
  { term: "Underfitting", meaning: "When a model is too simple to catch the pattern at all.", slug: "overfitting" },
  { term: "Weight", meaning: "The strength of one connection. Learning means adjusting the weights.", slug: "neural-network" },
];
