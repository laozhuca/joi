# Pose helpers shared by the rig's scripts: world-space rotations in, local bone rotations out.
import math
from mathutils import Matrix, Vector
RX = lambda a: Matrix.Rotation(math.radians(a), 3, 'X')
RY = lambda a: Matrix.Rotation(math.radians(a), 3, 'Y')

class Poser:
    def __init__(self, arm):
        self.arm, self.bones, self.pose, self.goal = arm, arm.data.bones, arm.pose.bones, {}

    def turn(self, name, R):   # world rotation of a bone on top of its rest pose
        self.goal[name] = R

    def along(self, a, b):
        return self.bones[b].head_local - self.bones[a].head_local

    def arm_swing(self, S, lift, twist, shrug, upper=None, fore=None):
        """Raise a straight arm through the side: lift -90 (down) .. 90 (overhead)."""
        s = 1 if S == 'Left' else -1
        out = Vector((s, 0, 0))
        up = lambda d: Vector((s * d[0], d[1], d[2])).normalized() if d else None
        self.turn(S + 'Shoulder', RY(-s * shrug))
        swing = RY(-s * lift) @ RX(twist)
        for part, a, b, aim in (('Arm', 'Arm', 'ForeArm', upper), ('ArmTwist', 'Arm', 'ForeArm', upper),
                                ('ForeArm', 'ForeArm', 'Hand', fore), ('Hand', 'ForeArm', 'Hand', fore)):
            turned = RY(-s * lift) @ RX(twist * .4) if part == 'Arm' else swing  # spread the twist along the arm
            R = turned @ self.along(S + a, S + b).rotation_difference(out).to_matrix()
            if aim:      # aim the segment exactly (used to match the reference model)
                now = R @ self.along(S + a, S + b)
                R = now.rotation_difference(up(aim)).to_matrix() @ R
            self.turn(S + part, R)

    def apply(self):
        world = {}
        for pb in self.pose:   # parents come before children
            above = world[pb.parent.name] if pb.parent else Matrix.Identity(3)
            world[pb.name] = self.goal.get(pb.name, above)
            rest = self.bones[pb.name].matrix_local.to_3x3()
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = (rest.inverted() @ above.inverted() @ world[pb.name] @ rest).to_quaternion()
