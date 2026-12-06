import math
import unittest

from simulation import Simulation


class SimulationTests(unittest.TestCase):
    def test_closed_figure_eight(self):
        sim = Simulation()
        sim.load_preset("figure8")
        opening = sim.get_body_data()
        sim.advance(12652)
        self.assertEqual(len(sim.bodies), 3)
        for body, initial in zip(sim.bodies, opening):
            self.assertLess(math.hypot(body.x - initial["x"], body.y - initial["y"]), 0.003)

    def test_tree_matches_direct_sum_at_zero_tolerance(self):
        sim = Simulation()
        for index in range(64):
            sim.add_body(1 + index % 4, index % 8 * 0.5, index // 8, 0, 0, 0)
        sim.compute_forces()
        reference = [(body.ax, body.ay) for body in sim.bodies]
        sim.config.barnesHut = True
        sim.config.barnesHutTheta = 0
        sim.compute_forces()
        for body, (ax, ay) in zip(sim.bodies, reference):
            self.assertLess(math.hypot(body.ax - ax, body.ay - ay), 1e-10)

    def test_overlap_chain_conserves_mass_and_momentum(self):
        sim = Simulation()
        for index in range(3):
            sim.add_body(1, index * 1.8, 0, index + 1, 0, 1)
        sim.handle_collisions()
        self.assertEqual(len(sim.bodies), 2)
        self.assertEqual(sum(body.mass for body in sim.bodies), 3)
        self.assertAlmostEqual(sum(body.mass * body.vx for body in sim.bodies), 6)

    def test_overlap_before_acceleration(self):
        sim = Simulation()
        sim.config.softening = 0
        sim.add_body(1, 0, 0, 0, 0, 0.025)
        sim.add_body(1, 0.001, 0, 0, 0, 0.025)
        sim.step()
        self.assertEqual(len(sim.bodies), 1)
        self.assertEqual(sim.bodies[0].mass, 2)
        self.assertAlmostEqual(sim.bodies[0].vx, 0)


if __name__ == "__main__":
    unittest.main()
